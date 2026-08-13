import { AudioLines, Image as ImageIcon, Newspaper, Radio, ShieldCheck } from "lucide-react";
import Link from "next/link";

export const metadata = {
  title: "About SIGNAL",
  description: "How SIGNAL combines independent music, open visual culture and restrained world news into one continuous broadcast.",
};

const transmission = [
  { index: "01", icon: Radio, title: "Music stays whole", copy: "Licensed tracks play from first note to last. Speech waits for a safe boundary; nothing talks over a recording." },
  { index: "02", icon: ImageIcon, title: "The screen keeps looking", copy: "Rights-reviewed art and photography rotate as a complete 16:9 television composition, with title, maker and credit always visible." },
  { index: "03", icon: Newspaper, title: "News earns airtime", copy: "A world desk ranks consequential reporting, removes duplicates and fluff, then preserves the publisher beside every headline." },
  { index: "04", icon: AudioLines, title: "A voice, disclosed", copy: "Short editorial scripts use an AI-generated voice. Delivery is configurable; factual, verbatim and review gates remain fixed." },
] as const;

export default function AboutPage() {
  return (
    <main className="about-shell">
      <nav className="about-nav" aria-label="About navigation">
        <Link className="wordmark" href="/">SIGNAL</Link>
        <span>Independent broadcast · Buenos Aires</span>
        <Link className="about-live-link" href="/"><i aria-hidden="true" /> Listen live</Link>
      </nav>

      <section className="about-hero">
        <div className="about-hero-copy">
          <span className="eyebrow">Station notes · 001</span>
          <h1>A station for looking and listening.</h1>
          <p>SIGNAL is a continuous, non-commercial transmission: independent music, beautiful open visual culture and only the world news that deserves interruption.</p>
        </div>
        <figure className="about-hero-visual">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/fallback/field-04.svg" alt="Abstract orbital composition created for SIGNAL" width="1920" height="1080" fetchPriority="high" />
          <figcaption><span>SIGNAL field study 04</span><span>Original system artwork · 16:9</span></figcaption>
        </figure>
      </section>

      <section className="about-manifesto" aria-labelledby="manifesto-title">
        <header><span className="eyebrow">Why it exists</span><h2 id="manifesto-title">The room is the interface.</h2></header>
        <blockquote>“Less choosing. More attention.”</blockquote>
        <div>
          <p>Most media asks you to browse before it gives you anything. SIGNAL begins immediately. Everyone joins the same live schedule, image sequence and editorial cadence, built to live on a television without turning it into another menu.</p>
          <p>Information stays in the frame. There are no popups, drawers or outbound links in the player. Music sits left, visual context sits right, and the world desk moves quietly below.</p>
        </div>
      </section>

      <section className="about-transmission" aria-labelledby="transmission-title">
        <header><span className="eyebrow">Transmission logic</span><h2 id="transmission-title">Four layers. One signal.</h2></header>
        <div className="about-transmission-grid">
          {transmission.map(({ index, icon: Icon, title, copy }) => (
            <article key={index}>
              <div><span>{index}</span><Icon size={22} strokeWidth={1.4} aria-hidden="true" /></div>
              <h3>{title}</h3>
              <p>{copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="about-covenant" aria-labelledby="covenant-title">
        <div><ShieldCheck size={28} strokeWidth={1.35} aria-hidden="true" /><span className="eyebrow">Editorial covenant</span><h2 id="covenant-title">Automation with an accountable edge.</h2></div>
        <ul>
          <li><strong>Source first.</strong><span>World headlines retain a named publisher; scripts retain claim-level sources.</span></li>
          <li><strong>Exception gate.</strong><span>Safe, well-sourced news can publish automatically; sensitive, uncertain or off-profile items stop for human review.</span></li>
          <li><strong>Rights visible.</strong><span>Every track and visual keeps provider, creator, license and credit metadata.</span></li>
          <li><strong>Privacy quiet.</strong><span>No account, fingerprint, microphone, precise location or cross-site identity.</span></li>
        </ul>
      </section>

      <footer className="about-footer">
        <p><span>SIGNAL</span> Broadcasting from Buenos Aires to any screen that will listen.</p>
        <Link href="/">Enter the live feed <Radio size={15} aria-hidden="true" /></Link>
      </footer>
    </main>
  );
}
