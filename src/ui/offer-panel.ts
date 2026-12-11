/**
 * The small panel a villager or a chest opens: a title, one or two lines, the
 * give and get rows with icons, a yes button and a close button.
 *
 * It is plain DOM like the other panels, so the same CSS tokens apply.
 */

export interface OfferSide {
  readonly icon: string;
  readonly label: string;
  readonly count: number;
}

export interface OfferPanelOptions {
  readonly title: string;
  readonly lines: readonly string[];
  readonly give: OfferSide | null;
  readonly get: OfferSide;
  readonly yesLabel: string;
  readonly enabled: boolean;
  readonly message: string;
  onYes(): void;
  onClose(): void;
}

export class OfferPanel {
  readonly element: HTMLDivElement;
  private readonly messageElement: HTMLElement;
  private readonly yesButton: HTMLButtonElement;

  constructor(options: OfferPanelOptions) {
    const element = document.createElement('div');
    element.className = 'vf-offer';
    element.innerHTML = `
      <div class="vf-offer__card" role="dialog" aria-label="${options.title}">
        <div class="vf-offer__head"><span>${options.title}</span></div>
        <p class="vf-offer__line">${options.lines.join('<br />')}</p>
        <div class="vf-offer__row">
          ${options.give ? this.side('give', options.give) : ''}
          ${options.give ? '<span class="vf-offer__arrow" aria-hidden="true">→</span>' : ''}
          ${this.side('get', options.get)}
        </div>
        <p class="vf-offer__message" data-offer-message>${options.message}</p>
        <div class="vf-offer__buttons">
          <button type="button" class="vf-offer__yes" data-action="offer-yes">${options.yesLabel}</button>
          <button type="button" class="vf-offer__close" data-action="offer-close">Close</button>
        </div>
      </div>
    `;
    const message = element.querySelector<HTMLElement>('[data-offer-message]');
    const yes = element.querySelector<HTMLButtonElement>('[data-action="offer-yes"]');
    const close = element.querySelector<HTMLButtonElement>('[data-action="offer-close"]');
    if (!message || !yes || !close) throw new Error('Offer markup is incomplete.');
    this.element = element;
    this.messageElement = message;
    this.yesButton = yes;
    yes.disabled = !options.enabled;
    yes.addEventListener('click', () => options.onYes());
    close.addEventListener('click', () => options.onClose());
  }

  private side(kind: 'give' | 'get', side: OfferSide): string {
    return `
      <div class="vf-offer__side vf-offer__side--${kind}">
        <img src="${side.icon}" alt="" draggable="false" />
        <span class="vf-offer__count">×${side.count}</span>
        <span class="vf-offer__label">${side.label}</span>
      </div>
    `;
  }

  setMessage(text: string): void {
    this.messageElement.textContent = text;
  }

  setEnabled(on: boolean): void {
    this.yesButton.disabled = !on;
  }

  dispose(): void {
    this.element.remove();
  }
}
