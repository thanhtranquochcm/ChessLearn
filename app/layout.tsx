import "./style.css";
import { LocaleProvider } from "../src/features/localization/i18n";
export const metadata = { title: "Tempo · Chess practice" };
export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <LocaleProvider>{children}</LocaleProvider>
        <footer>
          Tempo · GPL v3 or later <a href="/LICENSE.txt">License</a>{" "}
          <a href="/AUTHORS.txt">Stockfish contributors</a>{" "}
          <a href="/stockfish-source.tar.gz">Stockfish.js 17.1 source</a>
        </footer>
      </body>
    </html>
  );
}
