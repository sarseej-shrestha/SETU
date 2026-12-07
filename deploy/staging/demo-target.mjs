// Public deployment identifiers. Scripts that create an exercise must use this tenant.
export function demoTarget(env) {
  const expected = {
    SETU_WEB_HOST: "setu-development.onrender.com",
    VITE_SUPABASE_URL: "https://tfxfcbsjbthsianwbqny.supabase.co",
    SETU_EXERCISE_ORG: "d0779e1c-12bf-506d-8ab1-32235fc9c74c",
  };
  for (const [key, value] of Object.entries(expected)) {
    if (env[key] !== value)
      throw Error("Check the dedicated demo setting " + key);
  }
  return "https://" + expected.SETU_WEB_HOST;
}
