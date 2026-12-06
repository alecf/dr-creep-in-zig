// On-screen joystick for phones and tablets, shared by the site's game pages.
//
// It drives a game the way the keyboard does: each touch turns into
// keydown/keyup events (with both `key` and `code` set, bubbling) on the
// game's canvas, so the page's own keyboard handling needs no changes.
// The stick is joystick 1: arrows for directions (diagonals too), Space
// for fire. Extra buttons (Esc for a menu, say) are passed in.
//
//   import { mountTouchpad } from "../touchpad.js";
//   mountTouchpad(document.querySelector(".touch"), canvas,
//     [{ label: "Esc", key: "Escape", code: "Escape", title: "Menu" }]);
//
// The pad is shown only on touch screens (see .touch in theme.css), or
// after the first touch anywhere on the page.

const DIRS = {
  up: { key: "ArrowUp", code: "ArrowUp" },
  down: { key: "ArrowDown", code: "ArrowDown" },
  left: { key: "ArrowLeft", code: "ArrowLeft" },
  right: { key: "ArrowRight", code: "ArrowRight" },
};
const FIRE = { key: " ", code: "Space" };

// Every key stays down at least this long, so a quick tap still lands on
// a frame (the games read the stick once a frame).
const MIN_HOLD_MS = 50;
const pressedAt = new Map();
const pendingUp = new Map(); // a keyup waiting out MIN_HOLD_MS, by code

function send(target, type, k) {
  const fire = () => target.dispatchEvent(new KeyboardEvent(type, { key: k.key, code: k.code, bubbles: true, cancelable: true }));
  if (type === "keydown") {
    // Pressed again before its last release went out: the key just stays down.
    if (pendingUp.has(k.code)) { clearTimeout(pendingUp.get(k.code)); pendingUp.delete(k.code); return; }
    pressedAt.set(k.code, performance.now());
    fire();
    return;
  }
  const wait = MIN_HOLD_MS - (performance.now() - (pressedAt.get(k.code) ?? 0));
  if (wait <= 0) { fire(); return; }
  pendingUp.set(k.code, setTimeout(() => { pendingUp.delete(k.code); fire(); }, wait));
}

// A button held down while a finger is on it.
// Keep a finger's moves and release coming to `el` even if it slides off.
// It can throw (a pointer that's already gone); the pad works without it.
function capture(el, e) {
  try { el.setPointerCapture(e.pointerId); } catch {}
}

function holdButton(el, target, k) {
  let down = false;
  const press = (e) => {
    e.preventDefault(); // keep focus (and the keyboard handlers) on the canvas
    if (down) return;
    down = true;
    el.classList.add("on");
    capture(el, e);
    send(target, "keydown", k);
  };
  const release = () => {
    if (!down) return;
    down = false;
    el.classList.remove("on");
    send(target, "keyup", k);
  };
  el.addEventListener("pointerdown", press);
  el.addEventListener("pointerup", release);
  el.addEventListener("pointercancel", release);
  el.addEventListener("lostpointercapture", release);
  el.addEventListener("pointerleave", release); // if capture failed and the finger slid off
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}

export function mountTouchpad(container, target, extras = []) {
  container.innerHTML = "";
  container.setAttribute("aria-hidden", "true"); // keyboard users have the keyboard

  // The stick: where the finger is, relative to the centre, picks up to
  // two directions. Sliding the finger round changes them as it goes.
  const pad = document.createElement("div");
  pad.className = "touch-stick";
  for (const d of ["up", "down", "left", "right"]) {
    const arrow = document.createElement("span");
    arrow.className = `touch-arrow ${d}`;
    arrow.dataset.dir = d;
    pad.append(arrow);
  }
  let held = new Set();
  const setHeld = (next) => {
    for (const d of held) if (!next.has(d)) send(target, "keyup", DIRS[d]);
    for (const d of next) if (!held.has(d)) send(target, "keydown", DIRS[d]);
    held = next;
    for (const a of pad.children) a.classList.toggle("on", held.has(a.dataset.dir));
  };
  const aim = (e) => {
    const r = pad.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    const next = new Set();
    if (Math.hypot(x, y) > 0.12) { // a small dead zone in the middle
      const a = Math.atan2(y, x) * 180 / Math.PI; // 0 = right, 90 = down
      if (a > -67.5 && a < 67.5) next.add("right");
      if (a > 112.5 || a < -112.5) next.add("left");
      if (a > 22.5 && a < 157.5) next.add("down");
      if (a < -22.5 && a > -157.5) next.add("up");
    }
    setHeld(next);
  };
  let finger = null;
  pad.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    finger = e.pointerId;
    capture(pad, e);
    aim(e);
  });
  pad.addEventListener("pointermove", (e) => { if (e.pointerId === finger) aim(e); });
  const lift = (e) => { if (e.pointerId === finger) { finger = null; setHeld(new Set()); } };
  pad.addEventListener("pointerup", lift);
  pad.addEventListener("pointercancel", lift);
  pad.addEventListener("lostpointercapture", lift);
  pad.addEventListener("contextmenu", (e) => e.preventDefault());

  const buttons = document.createElement("div");
  buttons.className = "touch-buttons";
  const small = document.createElement("div");
  small.className = "touch-extras";
  for (const x of extras) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "touch-small";
    b.textContent = x.label;
    if (x.title) b.title = x.title;
    holdButton(b, target, x);
    small.append(b);
  }
  if (extras.length) buttons.append(small);
  const fire = document.createElement("button");
  fire.type = "button";
  fire.className = "touch-fire";
  fire.textContent = "Fire";
  holdButton(fire, target, FIRE);
  buttons.append(fire);

  container.append(pad, buttons);

  // Show the pad on a touch screen even where the browser doesn't report
  // a coarse pointer (some tablets with a keyboard attached).
  addEventListener("touchstart", () => document.documentElement.classList.add("touched"), { once: true, passive: true });
}
