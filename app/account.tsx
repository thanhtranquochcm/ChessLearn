import { createClient, type User } from "@supabase/supabase-js";
import { Icon } from "./icons";
import { useRef, useState } from "react";
import { useLocale } from "../src/features/localization/i18n";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const db = url && key ? createClient(url, key) : null;
export function Account({ user }: { user: User | null }) {
  const { t } = useLocale();
  const ref = useRef<HTMLDialogElement>(null),
    [message, set] = useState(""),
    [signup, toggle] = useState(false);
  if (!db)
    return (
      <small>
        <Icon name="person" />
         {t("guestPractice")}
      </small>
    );
  if (user) return <button onClick={() => db!.auth.signOut()}>{t("signOut")}</button>;
  return (
    <>
      <button onClick={() => ref.current?.showModal()}>{t("signIn")}</button>
      <dialog ref={ref}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const credentials = {
              email: String(data.get("email")),
              password: String(data.get("password")),
            };
            const res = signup
              ? await db!.auth.signUp(credentials)
              : await db!.auth.signInWithPassword(credentials);
            if (res.data.session) ref.current?.close();
             set(res.error?.message ?? t("confirmEmail"));
          }}
        >
          <h2>{signup ? t("createAccount") : t("welcomeBack")}</h2>
          <input
            required
            name="email"
            type="email"
             aria-label={t("email")}
             placeholder={t("email")}
          />
          <input
            required
            name="password"
            type="password"
            minLength={6}
             aria-label={t("password")}
             placeholder={t("password")}
          />
          <button>{signup ? t("signUp") : t("signIn")}</button>
          <button
            className="plain"
            type="button"
            onClick={() => {
              toggle(!signup);
              set("");
            }}
          >
             {signup ? t("useExistingAccount") : t("createAccount")}
          </button>
          <button
            type="button"
            className="plain"
            onClick={() => ref.current?.close()}
          >
             {t("close")}
          </button>
          <div role="status">{message}</div>
        </form>
      </dialog>
    </>
  );
}
