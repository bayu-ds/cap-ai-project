import cds from "@sap/cds";

export default function getLocalizeText(i18TextId, values = [], defaultText = "") {
  // 1. Fetch current language from the global async context (default to 'en')
  const currentLocale = cds.context?.locale || "en";

  // 2. Fetch the localized message properties layout
  const bundle = cds.i18n.messages.at(currentLocale);

  // 3. Reflect.has checks if the key actually exists in the .properties files.
  if (bundle && Reflect.has(bundle, i18TextId) && typeof bundle[i18TextId] === "function") {
    // format bundle.<i18n_property_key>(...values) to get the localized text>
    return bundle[i18TextId](...values);
  }

  // 4. Return custom fallback if text ID is not found
  return defaultText;
}
