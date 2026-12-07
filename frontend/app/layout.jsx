import "./style.css";
export const metadata = {
  title: "FinTrack | Personal finance",
  description: "Monthly spending, budgets and savings",
};
export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
