import type { aws_cognito as cognito } from 'aws-cdk-lib';
import { readFileSync } from 'node:fs';

// The look of Cognito's hosted sign-in pages, matched to the app's design tokens
// (web/src/index.css). Cognito has no setting for the typeface, so the wordmark is an image.

/** Cognito wants RRGGBBAA without the `#`. */
const STEEL = 'e3e4e1ff';
const RAIL = 'd3d5d1ff';
const SHEET = 'ffffffff';
const INK = '1d1f21ff';
const INK_SOFT = '34383bff';
const MUTED = '6b6f72ff';
const ALERT = 'c4001aff';
const ALERT_SOFT = 'fde5e7ff';

const outlined = { backgroundColor: SHEET, borderColor: INK, textColor: INK };
const filled = { backgroundColor: INK, borderColor: INK, textColor: SHEET };

/** Anything not set here keeps Cognito's default. The app has no dark mode, so neither do these. */
export const SIGN_IN_SETTINGS = {
  categories: {
    form: {
      displayGraphics: false,
      location: { horizontal: 'CENTER', vertical: 'CENTER' },
    },
    global: {
      colorSchemeMode: 'LIGHT',
      pageHeader: { enabled: false },
      pageFooter: { enabled: false },
      spacingDensity: 'REGULAR',
    },
  },
  componentClasses: {
    buttons: { borderRadius: 4 },
    divider: { lightMode: { borderColor: RAIL } },
    focusState: { lightMode: { borderColor: INK } },
    input: {
      borderRadius: 4,
      lightMode: {
        defaults: { backgroundColor: SHEET, borderColor: INK },
        placeholderColor: MUTED,
      },
    },
    inputDescription: { lightMode: { textColor: MUTED } },
    inputLabel: { lightMode: { textColor: INK } },
    link: {
      lightMode: { defaults: { textColor: INK }, hover: { textColor: MUTED } },
    },
    optionControls: {
      lightMode: {
        defaults: { backgroundColor: SHEET, borderColor: INK },
        selected: { backgroundColor: INK, foregroundColor: SHEET },
      },
    },
    statusIndicator: {
      lightMode: {
        error: { backgroundColor: ALERT_SOFT, borderColor: ALERT, indicatorColor: ALERT },
      },
    },
  },
  components: {
    alert: {
      borderRadius: 4,
      lightMode: { error: { backgroundColor: ALERT_SOFT, borderColor: ALERT } },
    },
    favicon: { enabledTypes: ['SVG'] },
    form: {
      borderRadius: 6,
      backgroundImage: { enabled: false },
      lightMode: { backgroundColor: SHEET, borderColor: INK },
      logo: { enabled: true, formInclusion: 'IN', location: 'START', position: 'TOP' },
    },
    idpButton: {
      standard: { lightMode: { defaults: outlined, hover: filled, active: filled } },
    },
    pageBackground: { image: { enabled: true }, lightMode: { color: STEEL } },
    pageText: {
      lightMode: { headingColor: INK, bodyColor: INK_SOFT, descriptionColor: MUTED },
    },
    primaryButton: {
      lightMode: {
        defaults: { backgroundColor: INK, textColor: SHEET },
        hover: { backgroundColor: INK_SOFT, textColor: SHEET },
        active: { backgroundColor: INK_SOFT, textColor: SHEET },
      },
    },
    secondaryButton: { lightMode: { defaults: outlined, hover: filled, active: filled } },
  },
};

export function signInAssets(): cognito.CfnManagedLoginBranding.AssetTypeProperty[] {
  return [
    asset('PAGE_BACKGROUND', 'SVG', '../assets/sign-in-background.svg'),
    asset('FORM_LOGO', 'PNG', '../assets/sign-in-logo.png'),
    asset('FAVICON_SVG', 'SVG', '../../web/public/icon.svg'),
  ];
}

function asset(category: string, extension: string, path: string) {
  const bytes = readFileSync(new URL(path, import.meta.url)).toString('base64');
  return { category, colorMode: 'LIGHT', extension, bytes };
}
