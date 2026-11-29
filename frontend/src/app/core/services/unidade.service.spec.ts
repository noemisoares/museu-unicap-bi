import { UnidadeService } from './unidade.service';

describe('UnidadeService', () => {
  const service = new UnidadeService();

  it('serves the fixed in-project catalogue (no Supabase dependency)', async () => {
    const page = await service.getUnidades({ page: 1, pageSize: 50 });

    expect(page.total).toBe(3);
    expect(page.items.map((unidade) => unidade.nome)).toContain('Museu de Arte Sacra');
    expect(page.items.some((unidade) => unidade.ativo === false)).toBe(true);
  });

  it('returns only active units when the status filter is true', async () => {
    const page = await service.getUnidades({ ativo: true, page: 1, pageSize: 50 });

    expect(page.items).toHaveLength(2);
    expect(page.items.every((unidade) => unidade.ativo)).toBe(true);
  });

  it('returns active and inactive units when the status filter is omitted', async () => {
    const page = await service.getUnidades({
      ativo: undefined,
      page: 1,
      pageSize: 50,
    });

    expect(page.items).toHaveLength(3);
    expect(page.items.some((unidade) => unidade.ativo)).toBe(true);
    expect(page.items.some((unidade) => !unidade.ativo)).toBe(true);
  });

  it('combines the name search with the status filter', async () => {
    const searchAll = await service.getUnidades({
      busca: 'galeria',
      page: 1,
      pageSize: 50,
    });
    const searchActiveOnly = await service.getUnidades({
      busca: 'galeria',
      ativo: true,
      page: 1,
      pageSize: 50,
    });

    expect(searchAll.items.map((unidade) => unidade.nome)).toEqual([
      'Galeria de Fotografias',
    ]);
    expect(searchActiveOnly.items).toHaveLength(0);
  });
});
