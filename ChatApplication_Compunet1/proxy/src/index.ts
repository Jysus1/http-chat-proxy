import "dotenv/config";
import express from "express";
import cors from "cors";
import morgan from "morgan";
import groups from "./routes/groups.js";
import messages from "./routes/messages.js";
import history from "./routes/history.js";

const app = express();

// Configuración básica
app.use(cors());
app.use(express.json());
app.use(morgan("dev"));

// Rutas
app.use("/api/groups", groups);
app.use("/api/messages", messages);
app.use("/api/history", history);

// Verificación de salud
app.get("/health", (req, res) => {
  res.json({ ok: true, status: "healthy" });
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`[PROXY] Proxy HTTP escuchando en http://localhost:${port}`);
  console.log(`[PROXY] Objetivo TCP: ${process.env.TCP_HOST || "127.0.0.1"}:${process.env.TCP_PORT || "5000"}`);
});

