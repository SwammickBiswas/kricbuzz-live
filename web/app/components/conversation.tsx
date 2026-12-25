"use client";
import { playerQuestion, playerText } from "../players";
import { useContext, useState } from "react";
import { auth, Sign } from "../providers";
import { api, demo, useRead } from "../api";

import { MessageCircle, Send, Sparkles } from "lucide-react";
export function Talk({ m, ai = false }: any) {
  const token = useContext(auth),
    root = "/matches/" + m.id,
    path = root + (ai ? "/ai/questions" : "/chat");
  const q = useRead(
    ai && !token ? "" : path,
    ai ? 0 : 20000,
    ai ? token : undefined,
  );
  const [local, save] = useState<any[]>([]),
    [msg, say] = useState(""),
    [busy, wait] = useState(false);
  const messages = demo
    ? local.concat(
        ai
          ? []
          : [
              { author: "Aarav", text: "What a shot! 🔥" },
              { author: "Maya", text: "This is going down to the wire." },
              { author: "Sam", text: "Who bowls the last over?" },
            ],
      )
    : ai
      ? q.data || []
      : q.data?.cycle === m.cycleId
        ? [...q.data.messages].reverse()
        : [];
  return (
    <div className="panel pad talk">
      <h3>
        {ai ? (
          <>
            <Sparkles />
            Match analyst
          </>
        ) : (
          <>
            <MessageCircle />
            Live chat
          </>
        )}
      </h3>
      {ai && (
        <p>
          {demo
            ? "Preview shows the current score only."
            : "Questions and match stats may be sent to Google Gemini. Avoid personal details."}
        </p>
      )}
      {!ai && !demo && <p>Messages may be checked by Google Gemini before appearing. Avoid personal details.</p>}
      <div className="messages">
        {messages.length ? (
          messages.map((p: any, i: number) => (
            <div key={p.id || i} className="message">
              {!ai && <span className="avatar">{p.author?.slice(0, 1)}</span>}
              <div>
                <b>{ai ? playerText(p.question) : p.author}</b>
                <div>{ai ? playerText(p.answer) : p.text}</div>
              </div>
            </div>
          ))
        ) : (
          <p>
            {q.isError
              ? "Unable to load messages"
              : ai
                ? "Ask about the match."
                : "Start the conversation."}
          </p>
        )}
      </div>
      {token || demo ? (
        <form
          className="compose"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget,
              text = String(new FormData(form).get("text")).trim();
            if (!text || busy) return;
            wait(true);
            say("");
            try {
              if (demo)
                save([
                  {
                    author: "You",
                    text,
                    question: text,
                    answer:
                      m.battingTeam +
                      " " +
                      m.score.runs +
                      "/" +
                      m.score.wickets,
                  },
                  ...local,
                ]);
              else {
                const r = await api(
                  path,
                  token,
                  ai ? { question: playerQuestion(text) } : { cycle: m.cycleId, text },
                );
                if (r.status === "PENDING") say("Message awaiting moderator review.");
                await q.refetch();
              }
              form.reset();
            } catch (e: any) {
              say(e.message);
            } finally {
              wait(false);
            }
          }}
        >
          <input
            required
            maxLength={250}
            name="text"
            placeholder={ai ? "Ask a question…" : "Write a message…"}
          />
          <button aria-label="Send" disabled={busy}>
            <Send />
          </button>
        </form>
      ) : (
        <Sign />
      )}
      <small>{msg}</small>
    </div>
  );
}
