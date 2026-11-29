import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { Pedagogical } from './pedagogical';
import { PedagogicalService } from '../../core/services/pedagogical.service';
import {
  clickButton,
  clickChoiceByLabel,
  clickRadio,
  setInputValue,
  settle,
  submitForm,
} from '../../testing/dom-helpers';

describe('Pedagogical', () => {
  let pedagogicalServiceMock: { submitEvaluation: ReturnType<typeof vi.fn> };

  const setup = async () => {
    const fixture = TestBed.createComponent(Pedagogical);
    await settle(fixture);
    return { fixture, element: fixture.nativeElement as HTMLElement };
  };

  const fillStepOne = (element: HTMLElement) => {
    setInputValue(element, 'institution-name', 'E.E.M. Sylvio Rabello');
    clickRadio(element, 'estadual');
    clickChoiceByLabel(element, 'Ensino Médio');
    setInputValue(element, 'students-count', '35');
  };

  const fillStepTwo = (element: HTMLElement) => {
    clickRadio(element, '5');
    clickRadio(element, 'excelente');
    clickRadio(element, 'adequado');
  };

  const goToFinalStep = async (fixture: Parameters<typeof settle>[0], element: HTMLElement) => {
    fillStepOne(element);
    clickButton(element, 'Avançar para Mediação');
    await settle(fixture);
    fillStepTwo(element);
    clickButton(element, 'Avançar para Avaliação Final');
    await settle(fixture);
  };

  beforeEach(async () => {
    pedagogicalServiceMock = { submitEvaluation: vi.fn() };
    TestBed.configureTestingModule({
      imports: [Pedagogical],
      providers: [
        provideRouter([]),
        { provide: PedagogicalService, useValue: pedagogicalServiceMock },
      ],
    });
  });

  it('should block advancing to step 2 while required school data is missing', async () => {
    const { fixture, element } = await setup();

    clickButton(element, 'Avançar para Mediação');
    await settle(fixture);

    expect(element.textContent).toContain('Informe o nome da instituição de ensino.');
    expect(element.textContent).not.toContain('Experiência Curricular');
  });

  it('should advance through the three steps when each one is valid', async () => {
    const { fixture, element } = await setup();

    fillStepOne(element);
    clickButton(element, 'Avançar para Mediação');
    await settle(fixture);
    expect(element.textContent).toContain('Experiência Curricular');

    fillStepTwo(element);
    clickButton(element, 'Avançar para Avaliação Final');
    await settle(fixture);
    expect(element.textContent).toContain('Contribuição & Continuidade');
  });

  it('should submit the pedagogical report and confirm with a protocol', async () => {
    pedagogicalServiceMock.submitEvaluation.mockResolvedValue({
      protocol: 'PED-2026-999999',
      evaluatedAt: '2026-10-18T11:00:00-03:00',
    });

    const { fixture, element } = await setup();

    await goToFinalStep(fixture, element);
    clickChoiceByLabel(element, 'Agendar novas visitas escolares?');
    setInputValue(element, 'suggestions', 'Roteiro excelente para História de PE.');
    submitForm(element);
    await settle(fixture);

    expect(pedagogicalServiceMock.submitEvaluation).toHaveBeenCalledWith(
      expect.objectContaining({
        institutionName: 'E.E.M. Sylvio Rabello',
        network: 'estadual',
        cycles: ['medio'],
        studentCount: 35,
        curriculumAlignmentScore: 5,
        mediatorsRating: 'excelente',
        materialsRating: 'adequado',
        interestedInFutureVisits: true,
      }),
    );
    expect(element.textContent).toContain('Relatório Enviado!');
    expect(element.textContent).toContain('PED-2026-999999');
  });

  it('should mask the contact phone and send only its digits', async () => {
    pedagogicalServiceMock.submitEvaluation.mockResolvedValue({
      protocol: 'PED-2026-777777',
      evaluatedAt: '2026-10-18T11:00:00-03:00',
    });

    const { fixture, element } = await setup();

    await goToFinalStep(fixture, element);
    clickChoiceByLabel(element, 'WhatsApp');
    await settle(fixture);
    setInputValue(element, 'contact-value', '81999998888');
    await settle(fixture);

    const phoneInput = element.querySelector<HTMLInputElement>('#contact-value');
    expect(phoneInput?.value).toBe('(81) 99999-8888');

    submitForm(element);
    await settle(fixture);

    expect(pedagogicalServiceMock.submitEvaluation).toHaveBeenCalledWith(
      expect.objectContaining({
        contactChannel: 'whatsapp',
        contactValue: '81999998888',
      }),
    );
  });

  it('should block the report when the contact phone is invalid', async () => {
    const { fixture, element } = await setup();

    await goToFinalStep(fixture, element);
    clickChoiceByLabel(element, 'WhatsApp');
    await settle(fixture);
    setInputValue(element, 'contact-value', '1234');
    submitForm(element);
    await settle(fixture);

    expect(element.textContent).toContain('Informe um telefone válido com DDD');
    expect(pedagogicalServiceMock.submitEvaluation).not.toHaveBeenCalled();
  });

  it('should not confirm the report when the API fails', async () => {
    pedagogicalServiceMock.submitEvaluation.mockRejectedValue(
      new Error('Serviço indisponível.'),
    );

    const { fixture, element } = await setup();

    await goToFinalStep(fixture, element);
    submitForm(element);
    await settle(fixture);

    expect(element.textContent).not.toContain('Relatório Enviado!');
    expect(element.textContent).toContain('Serviço indisponível.');
  });
});
