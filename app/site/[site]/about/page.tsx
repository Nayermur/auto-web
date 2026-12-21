import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSite } from "@/lib/sites";

type Params = Promise<{ site: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  return { title: `About ${getSite((await params).site)?.name ?? ""}` };
}

export default async function About({ params }: { params: Params }) {
  const site = getSite((await params).site);
  if (!site) notFound();
  return (
    <article className="post">
      <header className="post-head">
        <h1 className="post-title">About {site.name}</h1>
        <p className="post-dek">{site.tagline}</p>
      </header>
      <div className="prose">
        <p>{site.description}</p>
        <h2>What we cover</h2>
        <ul>{site.categories.map((c) => <li key={c}>{c}</li>)}</ul>
        <h2>How we work</h2>
        <p>
          Every story starts from reporting by established publications. We check the facts against the original
          source, write the story in our own words, edit it for accuracy and clarity, and link to the original
          reporting at the end of every article. Reports, rumours and leaks are always labelled as such.
        </p>
        <h2>Corrections</h2>
        <p>If you spot a mistake, the source article linked at the bottom of each story is the best place to verify it. We update stories when facts change.</p>
      </div>
    </article>
  );
}
