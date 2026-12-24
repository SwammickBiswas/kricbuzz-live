"use client";
import { useContext, useEffect } from "react";
import { SignInButton, SignUpButton } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { auth, pk } from "./providers";
import { demo } from "./api";
import Link from "next/link";
import { ArrowRight, Radio, Target, MessageCircle, Trophy } from "lucide-react";
export default function Welcome() {
  const token = useContext(auth),
    router = useRouter();
  useEffect(() => {
    if (token) router.replace("/matches");
  }, [token, router]);
  return (
    <div className="welcome">
      <div className="pitch">
        <div className="brand">
          <img src="/icon.svg" alt="" />
          Kricbuzz
        </div>
        <div>
          <div className="kicker">
            <Radio /> LIVE CRICKET
          </div>
          <h1>
            Every ball.
            <br />
            <em>Your call.</em>
          </h1>
          <div className="benefits">
            <span>
              <Target /> Predict overs
            </span>
            <span>
              <MessageCircle /> Join the chat
            </span>
            <span>
              <Trophy /> Climb the ranks
            </span>
          </div>
        </div>
      </div>
      <div className="door">
        <div>
          <div className="crease" aria-hidden>
            <i />
            <i />
            <i />
          </div>
          <h2>Welcome to Kricbuzz</h2>
          <p>
            Sign in to follow live matches, make predictions and track your
            points.
          </p>
          {token ? (
            <p>Opening your matches…</p>
          ) : demo ? (
            <Link className="primary" href="/matches">
              Explore sample matches <ArrowRight />
            </Link>
          ) : pk ? (
            <>
              <SignInButton mode="modal" forceRedirectUrl="/matches">
                <button className="primary">
                  Sign in <ArrowRight />
                </button>
              </SignInButton>
              <div className="register">
                New here?{" "}
                <SignUpButton mode="modal" forceRedirectUrl="/matches">
                  <button>Create an account</button>
                </SignUpButton>
              </div>
            </>
          ) : (
            <p role="alert">
              Add NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY to web/.env.local and
              restart the web container.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
