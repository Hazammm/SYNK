import { ThemeToggle } from "./SynkShell";
import styles from "./Auth.module.css";

// The theme switch in the corner of the sign-in and onboarding pages.
export default function AuthThemeCorner() {
  return <div className={styles.themeCorner}><ThemeToggle /></div>;
}
