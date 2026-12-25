const moving = new Set<object>();
let listening = false;

/**
 * Says that `who` starts or stops scrolling the page a bit in every frame. A browser takes each bit for a scroll of its own, and says every
 * time that it has ended ("scrollend"). The router then saves where the page is, which costs the browser many times what the frame does.
 * So that is kept back until the page is where it is going, and said once. (Not when it is `left` before that: the router would take
 * where it was for where the next page is.)
 */
export function scrolling(who: object, on: boolean, left = false): void {
  if (on) {
    moving.add(who);
    if (listening) return;
    listening = true;
    addEventListener("scrollend", (e) => moving.size && e.stopImmediatePropagation(), { capture: true });
  } else if (moving.delete(who) && !moving.size && !left) document.dispatchEvent(new Event("scrollend", { bubbles: true }));
}
