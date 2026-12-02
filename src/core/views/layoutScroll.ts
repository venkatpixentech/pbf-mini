/** E.g. on a screen switch; games use this instead of reaching for the layout's CSS classes. */
export function resetLayoutScroll() {
  document.querySelectorAll('.pbf-layout, .pbf-play-stage, .pbf-info').forEach((el) => el.scrollTo({ top: 0 }));
}
