export function mealIdea(date: Date) {
  const hour = new Date(date.getTime() + 330 * 60000).getUTCHours();
  if (hour >= 5 && hour < 11) return "Suggest a light breakfast";
  if (hour >= 11 && hour < 16) return "Suggest a Jain lunch";
  if (hour >= 16 && hour < 19) return "Suggest an evening snack";
  if (hour >= 19 && hour < 23) return "Suggest dinner under ₹400";
  return "Suggest a late-night snack";
}
