import React, { useContext, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Canvas } from '../components/book3d/fiber';
import OpeningBook from '../components/book3d/OpeningBook';
import BookCover from '../components/BookCover';
import { TutorDemo, Subjects, Faq, SECTIONS_CSS } from '../components/LandingSections';
import { apiClient } from '../api/client';
import { AuthContext } from '../context/AuthContext';
import { colors, money } from '../theme';
import { COPYRIGHT } from '../components/Copyright';

// What the text column says while the 3D book does the same thing beside it
const STEPS = [
  { title: 'Books you buy. A tutor that explains them.', body: 'Bookora is a bookstore with a study partner built in. Scroll to open the book.' },
  { title: 'Choose a book', body: 'Browse the shelf, add it to your bag and check out. Your orders stay in one place.' },
  { title: 'Ask what you didn’t get', body: 'Type the question the way you’d ask a friend. Follow up as often as you like.', ask: 'What is a React hook?' },
  { title: 'Get it in plain words', body: 'Answers draw on React, FastAPI and NLP textbooks, and search the web for the rest.', ask: 'Explain that more simply.' },
];
const stepFor = (p) => (p < 0.14 ? 0 : p < 0.42 ? 1 : p < 0.7 ? 2 : 3);

export default function LandingScreen({ navigation }) {
  const { user } = useContext(AuthContext);
  const stage = useRef(null);
  const progress = useRef(0);
  const [step, setStep] = useState(0);
  const [past, setPast] = useState(false); // scrolled off the dark hero
  const [books, setBooks] = useState([]);
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    // The shelf is a bonus: if the API is down the rest of the page still works
    apiClient.get('/books/').then((r) => setBooks(r.data)).catch(() => {});
  }, []);

  const onScroll = (e) => {
    const el = e.currentTarget;
    const travel = stage.current.offsetHeight - el.clientHeight;
    progress.current = Math.min(1, Math.max(0, el.scrollTop / travel));
    setStep(stepFor(progress.current));
    setPast(el.scrollTop > travel);
  };

  const toTop = (e) => e.currentTarget.closest('.bk').scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
  // Signed-in visitors have no Register/Login screens: every call to action goes to the store
  const join = () => (user ? navigation.popTo('Home') : navigation.navigate('Register'));
  const signIn = () => navigation.navigate('Login');
  const joinLabel = user ? 'Go to the store' : 'Create account';

  return (
    <View style={{ flex: 1 }}>
      <style>{CSS + SECTIONS_CSS}</style>
      <div className="bk" onScroll={onScroll}>
        <header className={`bk-bar ${past ? 'solid' : ''}`}>
          <button className="bk-mark" onClick={toTop} aria-label="Bookora, back to top">bookora<i>.</i></button>
          <nav>
            {!user && <button className="bk-btn bk-quiet" onClick={signIn}>Sign in</button>}
            <button className="bk-btn bk-main" onClick={join}>{joinLabel}</button>
          </nav>
        </header>

        <section ref={stage} className="bk-stage">
          <div className="bk-pin">
            <div className="bk-copy">
              {STEPS.map((s, i) => (
                <div key={s.title} className={`bk-step ${i === step ? 'on' : ''}`} aria-hidden={i !== step}>
                  {i === 0 ? <h1>{s.title}</h1> : <h2>{s.title}</h2>}
                  <p>{s.body}</p>
                  {s.ask && <p className="bk-ask">{s.ask}</p>}
                  {i === 0 && <button className="bk-btn bk-main bk-big" tabIndex={step === 0 ? 0 : -1} onClick={join}>Start reading</button>}
                </div>
              ))}
            </div>
            <div className="bk-canvas" aria-label="A book that opens and turns its pages as you scroll">
              <Canvas flat camera={{ position: [0, 0, 6], fov: 34 }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
                <OpeningBook target={progress} still={still} />
              </Canvas>
            </div>
          </div>
        </section>

        <TutorDemo onJoin={join} />

        {books.length > 0 && <Subjects books={books} onPick={join} signedIn={!!user} />}

        {books.length > 0 && (
          <section className="bk-shelf">
            <h2>On the shelf now</h2>
            <ul>
              {books.map((book) => (
                <li key={book.id}>
                  <button className="bk-book" onClick={join} aria-label={`${book.title} by ${book.author}, ${money(book.price)}`}>
                    <span className="bk-tilt"><BookCover book={book} width={170} compact /></span>
                    <strong>{book.title}</strong>
                    <span>{money(book.price)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <Faq />

        <section className="bk-end">
          <h2>Pick your first book.</h2>
          <button className="bk-btn bk-main bk-big" onClick={join}>{joinLabel}</button>
        </section>

        <footer className="bk-foot">
          <div>
            <span className="bk-mark">bookora<i>.</i></span>
            <p>Books you buy. A tutor that explains them.</p>
          </div>
          <nav aria-label="Footer">
            <h3>Bookora</h3>
            <button onClick={join}>{joinLabel}</button>
            {!user && <button onClick={signIn}>Sign in</button>}
            <button onClick={toTop}>Back to top</button>
          </nav>
          <div>
            <h3>Built with</h3>
            <p>React Native and Three.js<br />FastAPI and Supabase<br />LangGraph and Groq</p>
          </div>
          <small>{COPYRIGHT} Cover images from Open Library.</small>
        </footer>
      </div>
    </View>
  );
}

const CSS = `
.bk { position:absolute; inset:0; overflow-y:auto; overflow-x:hidden; background:#211814; color:#FFF4EC;
  font-family:"Segoe UI", system-ui, sans-serif; }
.bk h1, .bk h2, .bk p { margin:0; }
.bk h1 { font-size:clamp(36px, 5vw, 68px); line-height:1.04; letter-spacing:-0.025em; font-weight:900; text-wrap:balance; }
.bk h2 { font-size:clamp(28px, 3.4vw, 46px); line-height:1.1; letter-spacing:-0.02em; font-weight:900; text-wrap:balance; }

.bk-bar { position:sticky; top:0; z-index:2; height:72px; margin-bottom:-72px; display:flex; align-items:center;
  justify-content:space-between; padding:0 clamp(16px, 4vw, 56px); background:linear-gradient(#211814 45%, rgba(33,24,20,0)); }
.bk-bar.solid { background:#211814; }
.bk-bar nav { display:flex; gap:8px; }
.bk-mark { font-size:26px; font-weight:900; letter-spacing:-0.04em; }
button.bk-mark { font-family:inherit; color:inherit; background:none; border:0; padding:0; min-height:44px; cursor:pointer; }
.bk-mark i { font-style:normal; color:${colors.accent}; }

.bk-btn { font:inherit; font-size:15px; font-weight:800; height:44px; padding:0 20px; border:0; border-radius:999px;
  cursor:pointer; transition:transform .15s cubic-bezier(.32,.72,0,1), background-color .15s ease; }
.bk-btn:active { transform:scale(.97); }
.bk-main { background:${colors.accentDeep}; color:#fff; }
@media (hover:hover) { .bk-main:hover { background:#A33412; } .bk-quiet:hover { background:rgba(255,244,236,.12); } }
.bk-quiet { background:transparent; color:#FFF4EC; }
.bk-big { height:54px; padding:0 30px; margin-top:28px; font-size:17px; }
.bk button:focus-visible { outline:2px solid #FFF4EC; outline-offset:3px; }

.bk-stage { height:440vh; }
.bk-pin { position:sticky; top:0; height:100vh; display:grid; grid-template-columns:minmax(0,5fr) minmax(0,7fr);
  align-items:center; padding-left:clamp(20px, 6vw, 96px); box-sizing:border-box;
  background:radial-gradient(52% 62% at 72% 45%, #5A3E2E 0%, #211814 72%); isolation:isolate; overflow:hidden; }
/* afternoon light through window blinds, as in the app's rendered photos */
.bk-pin::before { content:""; position:absolute; inset:-10%; z-index:-1; pointer-events:none;
  background:repeating-linear-gradient(116deg, transparent 0 34px, rgba(255,190,130,.11) 56px 92px, transparent 114px 132px);
  -webkit-mask-image:radial-gradient(46% 58% at 76% 34%, #000 0%, transparent 100%);
  mask-image:radial-gradient(46% 58% at 76% 34%, #000 0%, transparent 100%); }
.bk-pin::after { content:""; position:absolute; left:0; right:0; bottom:0; height:17%; z-index:-1; pointer-events:none;
  background:linear-gradient(#3B2A20, #211814); box-shadow:inset 0 1px 0 rgba(255,220,185,.16); }
.bk-copy { display:grid; }
.bk-step { grid-area:1/1; align-self:center; opacity:0; transform:translateY(14px); visibility:hidden;
  transition:opacity .25s ease, transform .35s cubic-bezier(.32,.72,0,1), visibility .25s; }
.bk-step.on { opacity:1; transform:none; visibility:visible; }
.bk-step p { font-size:18px; line-height:1.55; color:#D9CCC0; margin-top:18px; max-width:44ch; }
.bk-step p.bk-ask { display:inline-block; background:#FFF4EC; color:#1B1A17; font-weight:700;
  padding:13px 20px; border-radius:22px 22px 4px 22px; margin-top:24px; }
.bk-canvas { height:100vh; min-width:0; position:relative; isolation:isolate; }
.bk-canvas::before { content:""; position:absolute; z-index:-1; left:28%; width:44%; bottom:8%; height:34px; border-radius:50%;
  background:rgba(0,0,0,.6); filter:blur(18px); animation:bk-breathe 2.86s ease-in-out infinite alternate; }
@keyframes bk-breathe { from { transform:scaleX(1.08); opacity:1; } to { transform:scaleX(.86); opacity:.6; } }

.bk-shelf, .bk-end { background:${colors.paper}; color:${colors.ink}; padding:88px clamp(20px, 6vw, 96px); }
.bk-shelf ul { list-style:none; margin:24px 0 0; padding:24px 4px 12px; display:flex; gap:32px; overflow-x:auto; perspective:1200px; }
.bk-shelf li { flex:0 0 170px; }
.bk-book { font:inherit; color:inherit; background:none; border:0; padding:0; width:170px; text-align:left; cursor:pointer;
  display:flex; flex-direction:column; gap:4px; }
.bk-book strong { font-size:15px; line-height:1.3; margin-top:14px; }
.bk-book > span:last-child { font-size:14px; color:${colors.inkSoft}; font-variant-numeric:tabular-nums; }
.bk-tilt { display:block; height:260px; transform-origin:left center; transition:transform .35s cubic-bezier(.32,.72,0,1);
  filter:drop-shadow(0 14px 14px rgba(27,26,23,.22)); }
.bk-book:hover .bk-tilt, .bk-book:focus-visible .bk-tilt { transform:rotateY(-22deg) translateY(-8px); }
.bk-book:focus-visible { outline-color:${colors.ink} !important; }
.bk-end { text-align:center; border-top:1px solid ${colors.line}; }

.bk-foot { display:grid; grid-template-columns:2fr 1fr 1fr; gap:40px; padding:64px clamp(20px, 6vw, 96px) 32px; }
.bk-foot h3 { margin:0 0 8px; font-size:15px; font-weight:800; }
.bk-foot p { font-size:15px; line-height:1.8; color:#C9BBAE; }
.bk-foot nav { display:flex; flex-direction:column; align-items:flex-start; }
.bk-foot nav button { font:inherit; font-size:15px; color:#C9BBAE; background:none; border:0; padding:0; min-height:40px; cursor:pointer;
  transition:color .15s ease; }
.bk-foot small { grid-column:1/-1; border-top:1px solid rgba(255,244,236,.14); padding-top:24px; font-size:13px; color:#A8998C; }
@media (hover:hover) { .bk-foot nav button:hover { color:#FFF4EC; } }

@media (max-width:860px) {
  .bk-pin { grid-template-columns:1fr; grid-template-rows:52vh 1fr; padding:0; }
  .bk-canvas { grid-row:1; height:52vh; padding-top:56px; box-sizing:border-box; }
  .bk-copy { grid-row:2; padding:0 20px; align-self:start; text-align:center; }
  .bk-step { align-self:start; }
  .bk-step p { margin-left:auto; margin-right:auto; font-size:16px; }
  .bk-quiet { padding:0 12px; }
  .bk-foot { grid-template-columns:1fr 1fr; }
  .bk-foot > div:first-child { grid-column:1/-1; }
  .bk-canvas::before { display:none; }
  .bk-pin::after { display:none; }
}
/* entrance: the hero copy arrives line by line */
.bk-step:first-child > * { animation:bk-rise .7s cubic-bezier(.32,.72,0,1) backwards; }
.bk-step:first-child > p { animation-delay:.12s; }
.bk-step:first-child > button { animation-delay:.24s; }
@keyframes bk-rise { from { opacity:0; translate:0 24px; } }
/* sections below rise into place as they scroll into view; browsers without scroll timelines just show them */
@supports (animation-timeline: view()) {
  .bk-demo > *, .bk-subjects li, .bk-shelf li, .bk-faq > *, .bk-end > * {
    animation:bk-reveal linear both; animation-timeline:view(); animation-range:entry 0% cover 32%; }
}
@keyframes bk-reveal { from { opacity:0; translate:0 90px; scale:.9; } }
/* shelf books hover in the air, each a little out of step */
.bk-book .bk-tilt > * { display:block; animation:bk-float 2.6s ease-in-out infinite alternate; }
.bk-shelf li:nth-child(3n+2) .bk-tilt > * { animation-delay:-.9s; }
.bk-shelf li:nth-child(3n) .bk-tilt > * { animation-delay:-1.8s; }
@keyframes bk-float { from { translate:0 5px; } to { translate:0 -9px; } }
.bk-bar { animation:bk-drop .6s cubic-bezier(.32,.72,0,1) backwards; }
@keyframes bk-drop { from { opacity:0; translate:0 -100%; } }
/* a soft pulse draws the eye to the main action */
.bk-big { animation:bk-glow 2.4s ease-out infinite; }
.bk-step:first-child > button.bk-big { animation:bk-rise .7s cubic-bezier(.32,.72,0,1) .24s backwards, bk-glow 2.4s ease-out 1s infinite; }
@keyframes bk-glow { 0% { box-shadow:0 0 0 0 rgba(224,86,42,.55); } 70%, 100% { box-shadow:0 0 0 18px rgba(224,86,42,0); } }
@media (prefers-reduced-motion: reduce) {
  .bk-step, .bk-tilt, .bk-btn { transition:none; transform:none; }
  .bk-step:first-child > *, .bk-step:first-child > button.bk-big, .bk-big, .bk-bar, .bk-book .bk-tilt > *, .bk-canvas::before, .bk-demo > *, .bk-subjects li, .bk-shelf li, .bk-faq > *, .bk-end > * { animation:none; }
}
`;
