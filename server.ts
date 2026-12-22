import express from "express";
import { createServer as createViteServer } from "vite";
import { Resend } from "resend";
import path from "path";
import dotenv from "dotenv";

dotenv.config();

const ALLOWED_SERVICES = new Set(["Web Design", "Data Analytics Dashboard", "Both"]);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: "32kb" }));

  // Request logging (method & path only, no sensitive payloads)
  app.use((req, _res, next) => {
    console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
    next();
  });

  // Health check
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // API routes FIRST
  app.post("/api/contact", async (req, res) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const rawService = typeof body.service === "string" ? body.service.trim() : "Web Design";
    const service = ALLOWED_SERVICES.has(rawService) ? rawService : "Web Design";
    const message = typeof body.message === "string" ? body.message.trim() : "";

    if (!name || !email || !message) {
      return res.status(400).json({ error: "Please fill in your name, email, and message." });
    }

    if (name.length > 120 || email.length > 254 || message.length > 5000) {
      return res.status(400).json({ error: "One or more fields exceed the allowed length." });
    }

    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      console.error("RESEND_API_KEY is not configured");
      return res.status(500).json({ error: "Email service is not configured right now. Please email y.wasono@gmail.com directly." });
    }

    try {
      const resend = new Resend(apiKey);
      const safeName = escapeHtml(name);
      const safeEmail = escapeHtml(email);
      const safeService = escapeHtml(service);
      const safeMessage = escapeHtml(message).replace(/\r?\n/g, "<br />");

      const { data, error } = await resend.emails.send({
        from: "YW Digital Contact <onboarding@resend.dev>",
        to: [process.env.CONTACT_EMAIL || "y.wasono@gmail.com"],
        replyTo: email,
        subject: `New Contact Form Submission: ${service}`,
        text: `New message from ${name}\nEmail: ${email}\nService: ${service}\n\nMessage:\n${message}`,
        html: `
          <h1>New Message from ${safeName}</h1>
          <p><strong>Email:</strong> ${safeEmail}</p>
          <p><strong>Service:</strong> ${safeService}</p>
          <p><strong>Message:</strong></p>
          <p>${safeMessage}</p>
        `,
      });

      if (error) {
        console.error("Resend API error:", error.name, error.statusCode);
        return res.status(502).json({ error: "Unable to send your message right now. Please email y.wasono@gmail.com directly." });
      }

      return res.status(200).json({ success: true, id: data?.id });
    } catch (error) {
      console.error("Resend request failed:", error instanceof Error ? error.message : "Unknown error");
      return res.status(500).json({ error: "Failed to send email. Please try again later." });
    }
  });

  // Ensure unknown /api/* requests return JSON instead of falling through to index.html
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found" });
  });

  // Vite middleware for development
  const isProd = process.env.NODE_ENV === "production";
  const distPath = path.join(process.cwd(), "dist");

  console.log(`Mode: ${isProd ? "production" : "development"}`);

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
