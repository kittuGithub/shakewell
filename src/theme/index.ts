export const theme = {
  colors: {
    background: "#0D0F12",
    surface: "#191D23",
    elevated: "#242A32",
    amber: "#F5A623",
    text: "#F5F1E9",
    muted: "#B5B7BE",
    line: "#363C46",
    danger: "#FF9C9C",
    success: "#9CDBB4",
  },
  spacing: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 },
  radius: { sm: 10, md: 20, lg: 28, pill: 999 },
  typography: { title: 34, heading: 24, body: 16, caption: 13 },
  fonts: { body: "DMSans_400Regular", heading: "DMSans_700Bold" },
  shadow: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 18,
    elevation: 6,
  },
};
export const flavors = [
  "Smoky",
  "Citrusy",
  "Herbal",
  "Sweet",
  "Spicy",
  "Bitter",
  "Fruity",
  "Zero-Proof",
] as const;
