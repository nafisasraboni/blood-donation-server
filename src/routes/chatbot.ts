import { Router } from "express";
import { askDeepseek } from "../utils/deepseek.js";

const router = Router();

router.post("/", async (req, res) => {
  const message = String(req.body?.message || "").trim();
  if (!message) {
    res.status(400).json({ success: false, message: "Message is required" });
    return;
  }
  if (message.length > 1000) {
    res.status(400).json({ success: false, message: "Message is too long" });
    return;
  }

  try {
    const reply = await askDeepseek(message);
    res.json({ success: true, data: { reply } });
  } catch (error) {
    console.error("Chatbot request failed:", error);
    res.status(502).json({
      success: false,
      message: "The blood donation assistant is temporarily unavailable. Please try again shortly.",
    });
  }
});

export default router;
