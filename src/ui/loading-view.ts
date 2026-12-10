export class LoadingView {
  readonly element: HTMLDivElement;
  private readonly stageElement: HTMLElement;
  private readonly detailElement: HTMLElement;
  private readonly percentElement: HTMLElement;
  private readonly fillElement: HTMLElement;
  private readonly barElement: HTMLElement;

  constructor() {
    const element = document.createElement('div');
    element.className = 'vf-screen vf-loading';
    element.setAttribute('role', 'status');
    element.setAttribute('aria-live', 'polite');
    element.innerHTML = `
      <div class="vf-loading__inner">
        <p class="vf-loading__brand">Voxel<span>fall</span></p>
        <p class="vf-loading__stage" data-stage>Calling the world</p>
        <div class="vf-loading__bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
          <div class="vf-loading__fill" data-fill></div>
        </div>
        <div class="vf-loading__meta">
          <span class="vf-loading__percent" data-percent>0%</span>
          <span class="vf-loading__detail" data-detail>Starting chunk workers</span>
        </div>
        <p class="vf-loading__tip">Tip: light comes from the top-left in every texture. Look at the block edges.</p>
      </div>
    `;

    const stage = element.querySelector<HTMLElement>('[data-stage]');
    const detail = element.querySelector<HTMLElement>('[data-detail]');
    const percent = element.querySelector<HTMLElement>('[data-percent]');
    const fill = element.querySelector<HTMLElement>('[data-fill]');
    const bar = element.querySelector<HTMLElement>('[role="progressbar"]');
    if (!stage || !detail || !percent || !fill || !bar) {
      throw new Error('Loading view markup is incomplete.');
    }

    this.element = element;
    this.stageElement = stage;
    this.detailElement = detail;
    this.percentElement = percent;
    this.fillElement = fill;
    this.barElement = bar;
  }

  update(progress: number, stage: string, detail: string): void {
    const clamped = Math.min(1, Math.max(0, progress));
    const percent = Math.round(clamped * 100);
    this.stageElement.textContent = stage;
    this.detailElement.textContent = detail;
    this.percentElement.textContent = `${percent}%`;
    this.fillElement.style.width = `${percent}%`;
    this.barElement.setAttribute('aria-valuenow', String(percent));
  }

  dispose(): void {
    this.element.remove();
  }
}
