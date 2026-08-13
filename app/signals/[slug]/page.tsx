import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import { ShareControls } from "@/components/signals/share-controls";
import { getSignal } from "@/lib/station/service";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const signal = await getSignal(slug);
  if (!signal) return {};
  return { title: signal.title, description: signal.dek ?? signal.radioScript };
}

export default async function SignalPage({ params }: Props) {
  const { slug } = await params;
  const signal = await getSignal(slug);
  if (!signal) notFound();
  return (
    <main className="page-shell">
      <nav className="page-nav"><Link className="wordmark" href="/">SIGNAL</Link><Link href="/">Listen live</Link></nav>
      <article className="editorial-page">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="editorial-page-image" src={signal.visual?.imageUrl ?? "/fallback/field-01.svg"} alt={signal.visual?.title ?? "SIGNAL abstract field"} width="1920" height="1080" fetchPriority="high" />
        <div className="editorial-copy">
          <span className="eyebrow">{signal.franchise?.replaceAll("_", " ")}</span>
          <h1>{signal.title}</h1>
          {signal.dek ? <p className="editorial-dek">{signal.dek}</p> : null}
          <ShareControls slug={slug} signalId={signal.id} />
          <div className="prose"><ReactMarkdown rehypePlugins={[rehypeSanitize]}>{signal.webBodyMd ?? signal.radioScript}</ReactMarkdown></div>
          <section className="source-list">
            <span className="eyebrow">Transcript</span><p>{signal.radioScript}</p>
            {signal.sourceUrls?.length ? <><span className="eyebrow">Sources</span><ul>{signal.sourceUrls.map((url) => <li key={url}><a href={url} rel="noreferrer">{url}</a></li>)}</ul></> : null}
            {signal.visual ? <p className="track-artist">Image: {signal.visual.creditLine}</p> : null}
            <p className="track-artist">Voice: AI-generated.</p>
          </section>
        </div>
      </article>
    </main>
  );
}
