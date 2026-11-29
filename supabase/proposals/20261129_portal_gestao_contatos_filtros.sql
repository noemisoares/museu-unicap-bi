-- =============================================================================
-- PROPOSTA (não aplicada) — filtros administrativos de contatos
--
-- Situação atual: o frontend carrega as páginas de `core.listar_contatos_admin`
-- (até 5.000 registros autorizados) e aplica busca/paginação no navegador. Isso
-- funciona para o volume atual, mas não escala para bases grandes.
--
-- Esta migration NÃO foi executada. Ela precisa de aprovação antes de ir para
-- `supabase/migrations/`. Ela apenas substitui a função SECURITY DEFINER já
-- existente, mantendo a mesma proteção (core.is_admin() e schema pii fechado).
--
-- O que muda no frontend depois de aplicada:
--   * DashboardService.getContacts(page, pageSize, filtros) passa os filtros
--     para o RPC e deixa de carregar todas as páginas.
-- =============================================================================

DROP FUNCTION IF EXISTS core.listar_contatos_admin(INTEGER, INTEGER);

CREATE OR REPLACE FUNCTION core.listar_contatos_admin(
  p_page      INTEGER DEFAULT 1,
  p_page_size INTEGER DEFAULT 10,
  p_busca     TEXT DEFAULT NULL,
  p_categoria TEXT DEFAULT NULL,   -- docente | individual | familia | pesquisa
  p_origem    TEXT DEFAULT NULL,   -- checkin | pedagogico
  p_inicio    TIMESTAMPTZ DEFAULT NULL,
  p_fim       TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = core, pii, public
AS $$
DECLARE
  v_total     INTEGER;
  v_offset    INTEGER;
  v_safe_page INTEGER;
  v_items     JSONB;
  v_busca     TEXT;
BEGIN
  IF NOT core.is_admin() THEN
    RAISE EXCEPTION 'Acesso nao autorizado.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_busca := NULLIF(LOWER(TRIM(COALESCE(p_busca, ''))), '');
  v_safe_page := GREATEST(1, COALESCE(p_page, 1));
  v_offset := (v_safe_page - 1) * GREATEST(1, COALESCE(p_page_size, 10));

  WITH all_contacts AS (
    SELECT
      c.id,
      COALESCE(c.nome, 'Visitante') AS name,
      CASE v.tipo_visita
        WHEN 'GRUPO_ESCOLAR' THEN 'Grupo Escolar • ' || v.qtd_visitantes || ' pessoas'
        WHEN 'FAMILIA'       THEN 'Família • ' || v.qtd_visitantes || ' pessoas'
        WHEN 'ACADEMICO'     THEN 'Pesquisa / Cultural'
        ELSE 'Visita individual'
      END AS detail,
      CASE v.tipo_visita
        WHEN 'GRUPO_ESCOLAR' THEN 'docente'
        WHEN 'FAMILIA'       THEN 'familia'
        WHEN 'ACADEMICO'     THEN 'pesquisa'
        ELSE 'individual'
      END AS category,
      COALESCE(c.whatsapp, '') AS phone,
      COALESCE(c.email, '') AS email,
      TRIM(
        COALESCE(v.cidade, 'Não informado') ||
        CASE WHEN v.bairro IS NOT NULL THEN ' (' || v.bairro || ')' ELSE '' END
      ) AS origin,
      COALESCE(v.data_hora, c.criado_em) AS "checkedInAt",
      c.consentimento AS consent,
      c.criado_em AS ordenacao_em,
      'checkin'::TEXT AS source
    FROM pii.contato c
    LEFT JOIN core.visitacao v ON v.id = c.visitacao_id
    WHERE c.consentimento = TRUE

    UNION ALL

    SELECT
      cp.id,
      apc.instituicao_nome AS name,
      'Docente • ' || apc.qtd_estudantes || ' estudantes' AS detail,
      'docente' AS category,
      COALESCE(cp.valor_contato, '') AS phone,
      '' AS email,
      'Formulário Pedagógico' AS origin,
      apc.criado_em AS "checkedInAt",
      cp.consentimento AS consent,
      cp.criado_em AS ordenacao_em,
      'pedagogico'::TEXT AS source
    FROM pii.contato_pedagogico cp
    JOIN core.avaliacao_pedagogica_completa apc ON apc.id = cp.avaliacao_pedagogica_id
    WHERE cp.consentimento = TRUE
  ),
  filtered AS (
    SELECT *
    FROM all_contacts ac
    WHERE (p_categoria IS NULL OR ac.category = p_categoria)
      AND (p_origem IS NULL OR ac.source = p_origem)
      AND (p_inicio IS NULL OR ac."checkedInAt" >= p_inicio)
      AND (p_fim IS NULL OR ac."checkedInAt" < p_fim)
      AND (
        v_busca IS NULL
        OR POSITION(v_busca IN LOWER(ac.name)) > 0
        OR POSITION(v_busca IN LOWER(ac.email)) > 0
        OR POSITION(v_busca IN LOWER(ac.phone)) > 0
        OR POSITION(v_busca IN LOWER(ac.origin)) > 0
      )
  )
  SELECT count(*)::INTEGER INTO v_total FROM filtered;

  SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb) INTO v_items
  FROM (
    SELECT id, name, detail, category, phone, email, origin, "checkedInAt", consent
    FROM filtered
    ORDER BY ordenacao_em DESC
    LIMIT GREATEST(1, COALESCE(p_page_size, 10))
    OFFSET v_offset
  ) t;

  RETURN jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'page', v_safe_page,
    'pageSize', GREATEST(1, COALESCE(p_page_size, 10))
  );
END;
$$;

REVOKE ALL ON FUNCTION core.listar_contatos_admin(INTEGER, INTEGER, TEXT, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION core.listar_contatos_admin(INTEGER, INTEGER, TEXT, TEXT, TEXT, TIMESTAMPTZ, TIMESTAMPTZ)
  TO authenticated;

COMMENT ON FUNCTION core.listar_contatos_admin IS
  'Lista contatos LGPD autorizados com busca, categoria, origem e período.';
