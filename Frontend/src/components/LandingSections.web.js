// Web-only sections of the landing page, below the 3D story. Styled by SECTIONS_CSS,
// which builds on the `.bk` rules in LandingScreen.web.js.
import React, { useState } from 'react';
import BookCover from './BookCover';
import { colors } from '../theme';

// Written by hand so the page works signed out. Labelled as examples on screen.
const EXAMPLES = [
  {
    ask: 'What is a React hook?',
    source: 'From the React textbook',
    answer: 'A hook lets a plain function component remember things. useState keeps a value between renders, and useEffect runs code after the screen updates.',
    next: ['When does useEffect run?', 'Show me a small example'],
  },
  {
    ask: 'Why does FastAPI use type hints?',
    source: 'From the FastAPI textbook',
    answer: 'The hints describe what a request should contain. FastAPI checks incoming data against them before your code runs, and builds the API docs from the same lines.',
    next: ['What happens if the data is wrong?', 'What is Pydantic?'],
  },
  {
    ask: 'What is a token in NLP?',
    source: 'From the NLP textbook',
    answer: 'A token is one small piece of text, a word or part of a word, that a model reads as a single unit. Splitting text this way is called tokenization.',
    next: ['Why split words into parts?', 'Quiz me on this'],
  },
  {
    ask: 'Explain closures in JavaScript',
    source: 'From a web search',
    answer: 'A closure is a function that keeps access to the variables around where it was created, even after that outer function has finished.',
    next: ['Where would I use one?', 'Explain that more simply'],
  },
];

const FAQ = [
  ['What can I ask Sage, the tutor?', 'Anything you are studying. It has React, FastAPI and natural language processing textbooks to draw on, and it can search the web for other topics.'],
  ['Do I need to buy a book first?', 'No. Create an account and the tutor is there from the start.'],
  ['Does the tutor read the book I bought?', 'Not yet. It answers from its own reference textbooks and from the web, so name the topic or paste the sentence you are stuck on.'],
  ['Will it remember what I asked?', 'Yes. Your chat is still there when you come back on the same device, so follow-ups like “give me an example” work. Start a new one whenever you like.'],
];

export function TutorDemo({ onJoin }) {
  const [picked, setPicked] = useState(0);
  const ex = EXAMPLES[picked];
  return (
    <section className="bk-demo" aria-labelledby="bk-demo-title">
      <div>
        <h2 id="bk-demo-title">Stuck on a line? Ask.</h2>
        <p className="bk-lead">Pick a question to see the kind of answer you get.</p>
        <div className="bk-questions" role="group" aria-label="Example questions">
          {EXAMPLES.map((e, i) => (
            <button key={e.ask} aria-pressed={i === picked} onClick={() => setPicked(i)}>{e.ask}</button>
          ))}
        </div>
      </div>

      <div className="bk-chat">
        <small>Example conversation</small>
        {/* every answer shares one grid cell, so the panel keeps the tallest one's height */}
        <div className="bk-answers" aria-live="polite">
          {EXAMPLES.map((e, i) => (
            <div key={e.ask} className={i === picked ? 'on' : ''} aria-hidden={i !== picked}>
              <p className="bk-me">{e.ask}</p>
              <p className="bk-them">{e.answer}</p>
              <span className="bk-source">{e.source}</span>
              <ul aria-label="Suggested follow-ups">{e.next.map((n) => <li key={n}>{n}</li>)}</ul>
            </div>
          ))}
        </div>
        <button className="bk-btn bk-main" onClick={onJoin} aria-label={`Ask your own question, after: ${ex.ask}`}>Ask your own</button>
      </div>
    </section>
  );
}

export function Subjects({ books, onPick, signedIn }) {
  const groups = Object.entries(
    books.reduce((all, b) => ({ ...all, [b.category]: [...(all[b.category] || []), b] }), {}),
  ).sort((a, b) => b[1].length - a[1].length);

  return (
    <section className="bk-subjects" aria-labelledby="bk-subjects-title">
      <h2 id="bk-subjects-title">Browse by subject</h2>
      <p className="bk-lead">{signedIn ? 'Pick a subject to head back to the store.' : 'Create an account to open a shelf and buy from it.'}</p>
      <ul>
        {groups.map(([name, list]) => (
          <li key={name}>
            <button onClick={onPick}>
              <span className="bk-fan" aria-hidden="true">
                {list.slice(0, 3).map((b) => <span key={b.id}><BookCover book={b} width={62} compact /></span>)}
              </span>
              <strong>{name}</strong>
              <span className="bk-count">{list.length} {list.length === 1 ? 'book' : 'books'}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Faq() {
  return (
    <section className="bk-faq" aria-labelledby="bk-faq-title">
      <h2 id="bk-faq-title">Good to know</h2>
      <div>
        {FAQ.map(([q, a]) => (
          <details key={q} name="bk-faq">
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export const SECTIONS_CSS = `
.bk-demo, .bk-subjects, .bk-faq { color:${colors.ink}; padding:88px clamp(20px, 6vw, 96px); -webkit-font-smoothing:antialiased; }
.bk .bk-lead { font-size:17px; line-height:1.55; color:${colors.inkSoft}; margin-top:12px; }
.bk-demo button:focus-visible, .bk-subjects button:focus-visible { outline-color:${colors.ink}; }

.bk-demo { background:${colors.paper}; display:grid; grid-template-columns:minmax(0,5fr) minmax(0,6fr); gap:clamp(32px, 6vw, 96px); align-items:center; }
.bk-questions { display:flex; flex-direction:column; align-items:flex-start; gap:8px; margin-top:28px; }
.bk-questions button { font:inherit; font-size:15px; font-weight:700; text-align:left; min-height:44px; padding:10px 18px; cursor:pointer;
  color:${colors.ink}; background:${colors.card}; border:1px solid ${colors.line}; border-radius:999px;
  transition:background-color .15s ease, border-color .15s ease, color .15s ease, transform .15s cubic-bezier(.32,.72,0,1); }
.bk-questions button:active { transform:scale(.97); }
.bk-questions button[aria-pressed="true"] { background:${colors.ink}; border-color:${colors.ink}; color:#FFF4EC; }
@media (hover:hover) { .bk-questions button[aria-pressed="false"]:hover { border-color:${colors.ink}; } }

.bk-chat { background:#2B201B; color:#FFF4EC; border-radius:32px; padding:28px; display:flex; flex-direction:column; align-items:flex-start;
  box-shadow:0 2px 2px rgba(58,36,24,.08), 0 8px 8px rgba(58,36,24,.08), 0 24px 24px rgba(58,36,24,.08); }
.bk-chat small { font-size:13px; color:#B9AA9D; }
.bk-answers { display:grid; width:100%; margin:16px 0 24px; }
.bk-answers > div { grid-area:1/1; display:flex; flex-direction:column; align-items:flex-start; opacity:0; visibility:hidden;
  transform:translateY(8px); transition:opacity .2s ease, transform .25s cubic-bezier(.32,.72,0,1), visibility .2s; }
.bk-answers > div.on { opacity:1; visibility:visible; transform:none; }
.bk .bk-me { align-self:flex-end; background:${colors.accentDeep}; font-weight:700; font-size:15px; padding:12px 18px; border-radius:20px 20px 4px 20px; }
.bk .bk-them { background:#FFF4EC; color:${colors.ink}; font-size:16px; line-height:1.55; padding:16px 20px; margin-top:16px;
  border-radius:20px 20px 20px 4px; max-width:52ch; text-wrap:pretty; }
.bk-source { font-size:13px; color:#B9AA9D; margin-top:8px; }
.bk-answers ul { list-style:none; display:flex; flex-wrap:wrap; gap:8px; margin:16px 0 0; padding:0; }
.bk-answers li { font-size:13px; color:#D9CCC0; padding:7px 12px; border-radius:999px; box-shadow:inset 0 0 0 1px rgba(255,244,236,.2); }

.bk-subjects { background:${colors.card}; }
.bk-subjects ul { list-style:none; margin:32px 0 0; padding:0; display:grid; gap:16px; grid-template-columns:repeat(auto-fill, minmax(240px, 1fr)); }
.bk-subjects li button { font:inherit; color:inherit; width:100%; height:100%; display:flex; flex-direction:column; align-items:flex-start;
  text-align:left; padding:0 20px 20px; border:0; border-radius:24px; background:${colors.paper}; cursor:pointer; transition:background-color .15s ease; }
.bk-subjects li button:active { background:${colors.line}; }
.bk-fan { display:flex; justify-content:center; align-items:flex-end; width:100%; height:136px; margin-bottom:16px; }
.bk-fan > span { display:block; margin:0 -8px; transform-origin:bottom center; filter:drop-shadow(0 6px 8px rgba(27,26,23,.2));
  transition:transform .25s cubic-bezier(.32,.72,0,1); }
.bk-fan > span:nth-child(2):nth-last-child(1), .bk-fan > span:nth-child(1):nth-last-child(2) { transform:rotate(-6deg); }
.bk-fan > span:nth-child(2):nth-last-child(1) { transform:rotate(6deg); }
.bk-fan > span:nth-child(1):nth-last-child(3) { transform:rotate(-9deg); }
.bk-fan > span:nth-child(2):nth-last-child(2) { position:relative; z-index:1; transform:translateY(-6px); }
.bk-fan > span:nth-child(3) { transform:rotate(9deg); }
@media (hover:hover) {
  .bk-subjects li button:hover { background:${colors.accentSoft}; }
  .bk-subjects li button:hover .bk-fan > span:nth-child(1):nth-last-child(3) { transform:rotate(-15deg) translateX(-6px); }
  .bk-subjects li button:hover .bk-fan > span:nth-child(3) { transform:rotate(15deg) translateX(6px); }
}
.bk-subjects strong { font-size:17px; }
.bk-count { font-size:14px; color:${colors.inkSoft}; font-variant-numeric:tabular-nums; }

.bk-faq { background:${colors.card}; display:grid; grid-template-columns:minmax(0,5fr) minmax(0,6fr); gap:32px clamp(32px, 6vw, 96px); align-items:start; }
.bk-faq details { border-bottom:1px solid ${colors.line}; }
.bk-faq details:first-child { border-top:1px solid ${colors.line}; }
.bk-faq summary { list-style:none; display:flex; justify-content:space-between; align-items:center; gap:16px; min-height:64px;
  font-size:17px; font-weight:700; cursor:pointer; }
.bk-faq summary::-webkit-details-marker { display:none; }
.bk-faq summary::after { content:"+"; font-size:24px; font-weight:400; color:${colors.accentDeep}; }
.bk-faq details[open] summary::after { content:"−"; }
.bk-faq summary:focus-visible { outline:2px solid ${colors.ink}; outline-offset:2px; }
.bk .bk-faq details p { font-size:16px; line-height:1.6; color:${colors.inkSoft}; max-width:60ch; padding-bottom:20px; text-wrap:pretty; }

@media (max-width:860px) {
  .bk-demo, .bk-subjects, .bk-faq { padding-top:64px; padding-bottom:64px; }
  .bk-demo, .bk-faq { grid-template-columns:minmax(0,1fr); }
  .bk-chat { padding:20px; border-radius:24px; }
  .bk-subjects ul { grid-template-columns:1fr 1fr; gap:12px; }
  .bk-subjects li button { padding:0 12px 16px; }
}
@media (prefers-reduced-motion: reduce) {
  .bk-answers > div { transform:none; transition:opacity .2s ease, visibility .2s; }
  .bk-fan > span, .bk-questions button { transition:none; }
}
`;
