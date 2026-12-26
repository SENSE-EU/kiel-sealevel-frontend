/** Lets the page draw and answer taps between long steps of loading. */
export const breathe = () =>
  new Promise<void>((resolve) => setTimeout(resolve));
