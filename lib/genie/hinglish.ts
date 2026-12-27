export function translateRequest(text: string) {
  return text
    .replace(/^(haan|हाँ|हां)( ji)?[.!]?$/i, "yes")
    .replace(/^(nahi|nahin|nhi|mat karo|rehne do|नहीं)[.!]?$/i, "no")
    .replace(
      /^(?:haan,? )?(?:isko |ise )?(do|teen|ek|\d+) kar do[.!]?$/i,
      (_, n) =>
        "make it " +
        ({ do: "2", teen: "3", ek: "1" }[
          n.toLowerCase() as "do" | "teen" | "ek"
        ] ?? n),
    )
    .replace(/^order (?:kahan|kaha) hai\??$/i, "track")
    .replace(/^cart dikhao$/i, "show cart")
    .replace(/^(?:mera )?order cancel kar do$/i, "cancel order")
    .replace(/^order (?:karo|kar do)$/i, "checkout")
    .replace(/\b(?:moongphali|mungfali|moongfali|mungphali)\b/gi, "peanut")
    .replace(/\banda\b/gi, "egg")
    .replace(/\bdoodh\b/gi, "dairy")
    .replace(
      /\b(peanuts?|dairy|eggs?|soy|gluten|shellfish|tree nuts?) (?:nahi|nahin|nhi|mat dalna|ke bina|se allergy hai)\b/gi,
      "no $1",
    )
    .replace(
      /\bbina (peanuts?|dairy|eggs?|soy|gluten|shellfish|tree nuts?)\b/gi,
      "no $1",
    )
    .replace(
      /₹?(\d+)\s*(?:rupaye|rupees|rs)?\s*(?:ke andar|se kam|ke neeche)\b/gi,
      "under $1",
    )
    .replace(/\b(?:kam|zyada nahi) (?:teekha|tikha)\b/gi, "less spicy")
    .replace(/\b(?:teekha|tikha|teekhi|tikhi)\b/gi, "spicy")
    .replace(/\bshakahari\b/gi, "vegetarian")
    .replace(/\b(?:dikhao|batao|suggest karo)\b/gi, "show")
    .replace(/\b(?:mujhe|mere liye)\b/gi, "get me")
    .replace(/\b(?:chahiye|mangwa do|order kar do)\b/gi, "please");
}
export function isHinglish(text: string) {
  return /\b(?:haan|nahi|nahin|nhi|dikhao|karo|chahiye|batao|mujhe|teekha|tikha|kuch|kar do|rupaye|andar|bina|hai|kam|mat|rehne do)\b|हाँ|हां|नहीं/i.test(
    text,
  );
}
export function localReply(s: string) {
  return s
    .replace("Place this order?", "Order kar doon?")
    .replace(
      "This exceeds ₹2,000. Acknowledge the amount before final review?",
      "Total ₹2,000 se zyada hai. Final review se pehle amount confirm karein?",
    )
    .replace(
      "Stopped. Your cart is unchanged.",
      "Rok diya. Aapka cart wahi hai.",
    )
    .replace("Your cart is empty.", "Aapka cart khaali hai.")
    .replace(
      "What kind of food are you in the mood for?",
      "Kya khaana pasand karenge?",
    )
    .replace(
      "I couldn’t find a matching dish within your food and delivery limits. Try a different dish or cuisine.",
      "Aapki limits mein koi dish nahi mili. Kuch aur try karein?",
    )
    .replace(
      /^Order placed for (₹\d+)\. Follow its progress below\.$/,
      "$1 ka order ho gaya. Neeche track karein.",
    )
    .replace("Order cancelled.", "Order cancel ho gaya.");
}
