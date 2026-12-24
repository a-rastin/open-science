export const managerStyles = `
* { box-sizing: border-box; }
:root { color-scheme: light; --ink: #173537; --muted: #52686b; --line: #d6e2df; --accent: #13675d; }
body { margin: 0; background: #f2f6f5; color: var(--ink); font: 1rem/1.85 Tahoma, "Segoe UI", sans-serif; overflow-wrap: anywhere; }
header { background: #123d40; color: white; border-block-end: 3px solid #68b7a5; }
.masthead, main { width: min(68rem, calc(100% - 2rem)); margin-inline: auto; }
.masthead, .brand, nav { display: flex; align-items: center; flex-wrap: wrap; gap: .75rem; }
.masthead { padding-block: .9rem; gap: clamp(.8rem, 3vw, 2.5rem); }
.brand { font-size: 1.25rem; font-weight: bold; }
.masthead form { margin-inline-start: auto; }
.masthead a { color: #e0f2ec; padding: .3rem .5rem; }
.masthead button { background: transparent; border: 1px solid #86aaa6; }
main { margin-block: clamp(2rem, 5vw, 4rem); }
.compact, dl, section, li, .empty { background: white; border: 1px solid var(--line); border-radius: .9rem; padding: clamp(1rem, 3vw, 1.75rem); }
.compact { max-width: 32rem; margin-block-start: clamp(2rem, 10vh, 7rem); box-shadow: 0 14px 40px #1735370c; }
.eyebrow { color: var(--accent); margin: 0; font-size: .82rem; font-weight: bold; }
h1, h2 { line-height: 1.5; }
h1 { margin: .25rem 0 1.4rem; font-size: clamp(1.7rem, 4vw, 2.35rem); }
h2 { margin: 0 0 .8rem; font-size: 1.2rem; }
a { color: var(--accent); text-underline-offset: .25em; }
nav a { text-decoration: none; }
a:hover { text-decoration: underline; }
:focus-visible { outline: 3px solid #c17a13; outline-offset: 3px; }
.filters { gap: .35rem; margin-block-end: 1.2rem; }
.filters a { padding: .4rem .9rem; color: var(--ink); border: 1px solid var(--line); border-radius: 2rem; background: white; }
.filters a[aria-current] { color: white; background: var(--ink); border-color: var(--ink); }
ul { list-style: none; margin: 0; padding: 0; display: grid; gap: .75rem; }
li { display: flex; align-items: baseline; flex-wrap: wrap; gap: .45rem 1.5rem; color: var(--muted); font-size: .94rem; }
li > a { flex-basis: 100%; font-size: 1.1rem; font-weight: bold; }
li > a + span { background: #e5f3ee; color: #245c51; border-radius: .4rem; padding-inline: .5rem; }
dl { display: grid; grid-template-columns: minmax(6rem, 1fr) minmax(0, 3fr); margin: 0 0 1rem; }
dt, dd { margin: 0; padding: .55rem .25rem; border-block-end: 1px solid var(--line); }
dt { color: var(--muted); }
dt:last-of-type, dd:last-of-type { border: 0; }
section { margin-block-start: 1.2rem; }
section li { background: #f6f9f8; }
section p, li p { margin: 0; }
.empty { color: var(--muted); text-align: center; padding-block: 3rem; border-style: dashed; }
button, input { font: inherit; max-width: 100%; }
button { border: 0; border-radius: .5rem; padding: .4rem 1rem; background: var(--accent); color: white; cursor: pointer; }
button:hover { filter: brightness(.9); }
.danger { background: #fff1ed; color: #963726; }
.workspace > form { display: inline-flex; gap: .7rem; flex-wrap: wrap; align-items: center; margin: .25rem 0 .25rem .4rem; max-width: 100%; }
.flash, .error, .overdue, .payment-attention { padding: .3rem .7rem; border-radius: .45rem; }
.flash { background: #dff3ea; color: #175441; }
.error, .overdue { background: #ffebe6; color: #923b2c; }
.payment-attention { background: #fff2cc; color: #76500c; }
@media (max-width: 34rem) {
  .masthead nav { order: 1; flex-basis: 100%; }
  .masthead { gap: .4rem; }
  li { align-items: flex-start; flex-direction: column; }
  li > a { flex-basis: auto; }
}
`;
