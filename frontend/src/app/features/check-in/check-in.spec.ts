import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { CheckIn } from './check-in';
import { CheckInService } from '../../core/services/checkin.service';
import {
  clickRadio,
  setInputValue,
  settle,
  submitForm,
} from '../../testing/dom-helpers';

describe('CheckIn', () => {
  let checkInServiceMock: { submitCheckIn: ReturnType<typeof vi.fn> };

  const setup = async () => {
    const fixture = TestBed.createComponent(CheckIn);
    await settle(fixture);
    return { fixture, element: fixture.nativeElement as HTMLElement };
  };

  const fillVisitorProfile = async (
    fixture: Parameters<typeof settle>[0],
    element: HTMLElement,
  ) => {
    clickRadio(element, 'adulto');
    clickRadio(element, 'comunidade');
    clickRadio(element, 'PE');
    clickRadio(element, 'Recife');
    await settle(fixture);
    clickRadio(element, 'Boa Vista');
  };

  beforeEach(async () => {
    checkInServiceMock = { submitCheckIn: vi.fn() };
    TestBed.configureTestingModule({
      imports: [CheckIn],
      providers: [
        provideRouter([]),
        { provide: CheckInService, useValue: checkInServiceMock },
      ],
    });
  });

  it('should render the four MVP visit types', async () => {
    const { element } = await setup();
    for (const label of ['Individual', 'Família', 'Grupo Escolar', 'Cultural / Pesquisa']) {
      expect(element.textContent).toContain(label);
    }
  });

  it('should block submission and show validation messages when required choices are missing', async () => {
    const { fixture, element } = await setup();

    submitForm(element);
    await settle(fixture);

    expect(element.textContent).toContain('Selecione o tipo de visita.');
    expect(checkInServiceMock.submitCheckIn).not.toHaveBeenCalled();
  });

  it('should not require the group size for individual visits', async () => {
    const { element } = await setup();
    expect(element.querySelector('#visitor-count')).toBeNull();
  });

  it('should require a positive group size for school visits', async () => {
    const { fixture, element } = await setup();

    clickRadio(element, 'escola');
    await settle(fixture);
    expect(element.querySelector('#visitor-count')).not.toBeNull();

    await fillVisitorProfile(fixture, element);
    submitForm(element);
    await settle(fixture);

    expect(element.textContent).toContain(
      'Informe a quantidade de pessoas do grupo (mínimo 1).',
    );
    expect(checkInServiceMock.submitCheckIn).not.toHaveBeenCalled();
  });

  it('should submit the check-in and show the protocol after success', async () => {
    checkInServiceMock.submitCheckIn.mockResolvedValue({
      protocol: 'CHK-2026-777777',
      checkedInAt: '2026-10-18T09:12:00-03:00',
    });

    const { fixture, element } = await setup();

    clickRadio(element, 'individual');
    await fillVisitorProfile(fixture, element);
    submitForm(element);
    await settle(fixture);

    expect(checkInServiceMock.submitCheckIn).toHaveBeenCalledWith(
      expect.objectContaining({ visitType: 'individual', visitorCount: 1 }),
    );
    expect(element.textContent).toContain('Acesso Liberado');
    expect(element.textContent).toContain('CHK-2026-777777');
  });

  it('should not show success and should keep an error message when the API fails', async () => {
    checkInServiceMock.submitCheckIn.mockRejectedValue(new Error('Serviço indisponível.'));

    const { fixture, element } = await setup();

    clickRadio(element, 'individual');
    await fillVisitorProfile(fixture, element);
    setInputValue(element, 'contact-email', 'visitante@exemplo.com.br');
    element.querySelector<HTMLInputElement>('.consent input')?.click();
    await settle(fixture);
    submitForm(element);
    await settle(fixture);

    expect(element.textContent).not.toContain('Acesso Liberado');
    expect(element.textContent).toContain('Serviço indisponível.');
    const emailInput = element.querySelector<HTMLInputElement>('#contact-email');
    expect(emailInput?.value).toBe('visitante@exemplo.com.br');
  });

  it('should mask the phone and send only its digits', async () => {
    checkInServiceMock.submitCheckIn.mockResolvedValue({
      protocol: 'CHK-2026-888888',
      checkedInAt: '2026-10-18T09:12:00-03:00',
    });

    const { fixture, element } = await setup();

    clickRadio(element, 'individual');
    await fillVisitorProfile(fixture, element);
    setInputValue(element, 'contact-phone', '81999998888');
    element.querySelector<HTMLInputElement>('.consent input')?.click();
    await settle(fixture);

    const phoneInput = element.querySelector<HTMLInputElement>('#contact-phone');
    expect(phoneInput?.value).toBe('(81) 99999-8888');

    submitForm(element);
    await settle(fixture);

    expect(checkInServiceMock.submitCheckIn).toHaveBeenCalledWith(
      expect.objectContaining({
        contact: expect.objectContaining({ phone: '81999998888' }),
      }),
    );
  });

  it('should block submission when the phone is incomplete', async () => {
    const { fixture, element } = await setup();

    clickRadio(element, 'individual');
    await fillVisitorProfile(fixture, element);
    setInputValue(element, 'contact-phone', '1234');
    submitForm(element);
    await settle(fixture);

    expect(element.textContent).toContain('Informe um telefone válido com DDD');
    expect(checkInServiceMock.submitCheckIn).not.toHaveBeenCalled();
  });

  it('should block submission when the e-mail format is invalid', async () => {
    const { fixture, element } = await setup();

    clickRadio(element, 'individual');
    await fillVisitorProfile(fixture, element);
    setInputValue(element, 'contact-email', 'visitante-sem-arroba');
    submitForm(element);
    await settle(fixture);

    expect(element.textContent).toContain('Digite um e-mail válido.');
    expect(checkInServiceMock.submitCheckIn).not.toHaveBeenCalled();
  });

  it('should require the LGPD authorisation when contact data is informed', async () => {
    const { fixture, element } = await setup();

    clickRadio(element, 'individual');
    await fillVisitorProfile(fixture, element);
    setInputValue(element, 'contact-email', 'visitante@exemplo.com.br');
    await settle(fixture);

    // Immediate hint next to the checkbox, before any submit attempt.
    expect(element.textContent).toContain('Marque a autorização acima');

    submitForm(element);
    await settle(fixture);

    expect(element.textContent).toContain('Marque a autorização para receber o boletim');
    expect(element.textContent).toContain('Check-in ainda não concluído');
    expect(checkInServiceMock.submitCheckIn).not.toHaveBeenCalled();
  });

  it('should require a contact channel when the LGPD consent is checked', async () => {
    const { fixture, element } = await setup();

    clickRadio(element, 'individual');
    await fillVisitorProfile(fixture, element);
    const consent = element.querySelector<HTMLInputElement>('.consent input');
    consent?.click();
    submitForm(element);
    await settle(fixture);

    expect(element.textContent).toContain(
      'Informe um telefone ou e-mail para autorizar',
    );
    expect(checkInServiceMock.submitCheckIn).not.toHaveBeenCalled();
  });
});
