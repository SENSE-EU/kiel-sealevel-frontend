import { MathUtils, Vector3, type PerspectiveCamera } from 'three';

/**
 * Labels pinned to a point in the scene, for the "made visible" layers of the scenes' hotspot effects: they say
 * that what is drawn can't be seen in reality.
 */

type Locale = 'en' | 'de';
/** Pixels at the top of the screen a pinned label stays out of. */
const HEADER_CLEARANCE = 120;

export type LabelText = Record<Locale, [title: string, note: string]>;

/** The element labels are drawn in (over the canvas), and the page language. */
export interface Overlay {
  element: HTMLElement;
  locale: () => string;
}

/** A label pinned to a point in the scene, drawn over the canvas. */
export function createLabel(
  { element: overlay, locale: pageLocale }: Overlay,
  text: LabelText,
  warm: boolean,
) {
  const element = document.createElement('div');
  const title = document.createElement('b');
  const note = document.createElement('span');
  element.append(title, note);
  element.setAttribute('aria-hidden', 'true');
  // Already in the page language: browser page translation would mangle it.
  element.setAttribute('translate', 'no');
  Object.assign(element.style, {
    position: 'absolute',
    left: '0',
    top: '0',
    transform: 'translate(-50%, -100%)',
    padding: '5px 10px',
    borderRadius: '8px',
    pointerEvents: 'none',
    background: warm ? 'rgba(20, 16, 8, 0.6)' : 'rgba(6, 18, 24, 0.6)',
    color: warm ? '#f3d9a0' : '#bfeaff',
    border: `1px solid ${warm ? 'rgba(243, 200, 120, 0.35)' : 'rgba(120, 210, 255, 0.35)'}`,
    backdropFilter: 'blur(6px)',
    fontSize: '12px',
    fontWeight: '600',
    lineHeight: '1.3',
    textAlign: 'center',
    whiteSpace: 'nowrap',
    visibility: 'hidden',
  } satisfies Partial<CSSStyleDeclaration>);
  Object.assign(note.style, {
    display: 'block',
    fontSize: '10.5px',
    fontWeight: '400',
    opacity: '0.8',
  });
  overlay.append(element);
  let shownLocale = '';
  const projected = new Vector3();
  return {
    /** Shows the label at `point`, or hides it. `edge` lets it sit a little off screen, pinned to the edge. */
    update(
      point: Vector3 | null,
      camera: PerspectiveCamera,
      opacity = 1,
      edge = false,
    ) {
      if (!point) {
        element.style.visibility = 'hidden';
        return;
      }
      projected.copy(point).project(camera);
      const limitX = edge ? 1.6 : 0.95;
      const limitY = edge ? 1.2 : 0.95;
      if (
        projected.z >= 1 ||
        Math.abs(projected.x) > limitX ||
        Math.abs(projected.y) > limitY
      ) {
        element.style.visibility = 'hidden';
        return;
      }
      const locale: Locale = pageLocale() === 'de' ? 'de' : 'en';
      if (locale !== shownLocale) {
        shownLocale = locale;
        [title.textContent, note.textContent] = text[locale];
      }
      const width = overlay.clientWidth;
      const height = overlay.clientHeight;
      if (edge) {
        const margin = Math.min(0.8, (110 / width) * 2);
        projected.x = MathUtils.clamp(projected.x, -1 + margin, 1 - margin);
        // Clear of the header (title, language switch, visited count). The label hangs above its point.
        const clearance = HEADER_CLEARANCE + element.offsetHeight;
        const top = Math.min(0.85, 1 - (2 * clearance) / height);
        projected.y = MathUtils.clamp(projected.y, -0.8, top);
      }
      element.style.translate = `${((projected.x + 1) / 2) * width}px ${((1 - projected.y) / 2) * height}px`;
      element.style.opacity = opacity.toFixed(2);
      element.style.visibility = 'visible';
    },
    dispose() {
      element.remove();
    },
  };
}
