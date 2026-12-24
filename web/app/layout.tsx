import Providers from "./providers";
import "@fontsource-variable/geist";
import "@fontsource/barlow-condensed/700.css";
import "./style.css";
import "./pages.css";
export const metadata = {
  title: "Kricbuzz • Live cricket",
  description: "Live cricket scores, ball-by-ball coverage and predictions.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
