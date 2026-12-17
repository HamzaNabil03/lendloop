import { Show, SignInButton, SignUpButton } from "@clerk/nextjs";
import { preloadQuery } from "convex/nextjs";
import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import { HowItWorks, StageScenes } from "@/components/Illustrations";
import { PreloadedPublicTools, PublicTools } from "@/components/PublicTools";
import { StoryCanvas } from "@/components/story/StoryCanvas";
import { api } from "@/convex/_generated/api";

/** The tools are in the first HTML response, then stay live in the browser. */
async function AvailableTools() {
  await connection(); // Per request: never bake the list into the build.
  const preloaded = await preloadQuery(api.tools.listPublic).catch((error: unknown) => {
    console.error("Could not preload the public list:", error);
    return null;
  });
  // The browser may still reach Convex when this server cannot.
  return preloaded ? <PreloadedPublicTools preloaded={preloaded} /> : <PublicTools />;
}

export default function HomePage() {
  return (
    <>
      {/* The stage stays in view while the text scrolls: see .story in globals.css. */}
      <section className="story">
        <div className="hero">
          <h1>Borrow what you need. Lend what you don’t.</h1>
          <p>
            LendLoop is the neighborhood’s shared tool shed. Find a tool, pick your
            dates, and ask the neighbor who owns it.
          </p>
          <Suspense fallback={null}>
            <Show
              when="signed-in"
              fallback={
                <div className="actions">
                  <SignInButton mode="modal" forceRedirectUrl="/dashboard">
                    <button type="button" className="primary">
                      Sign in to lend or borrow
                    </button>
                  </SignInButton>
                  <SignUpButton mode="modal" forceRedirectUrl="/dashboard">
                    <button type="button">Create an account</button>
                  </SignUpButton>
                </div>
              }
            >
              <div className="actions">
                <Link href="/dashboard" className="button primary">
                  Go to your dashboard
                </Link>
              </div>
            </Show>
          </Suspense>
          <p className="see-tools">
            <a href="#tools">See the tools near you</a>
          </p>
        </div>
        <div className="stage-track">
          <div className="stage">
            <StageScenes />
            <StoryCanvas />
          </div>
        </div>
        <div className="story-steps">
          <h2>How it works</h2>
          <HowItWorks />
        </div>
      </section>

      <h2 id="tools">Available in the neighborhood</h2>
      <Suspense fallback={<p className="muted">Loading tools…</p>}>
        <AvailableTools />
      </Suspense>
    </>
  );
}
