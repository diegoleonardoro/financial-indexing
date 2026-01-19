// src/observability/logger.ts
import pino from "pino";
import { config } from "../config/environment.js";

// Simple logger without pino-pretty transport for compatibility
export const logger = pino({
  level: config.nodeEnv === "production" ? "info" : "debug",
  // Use basic formatting - no external transport needed
  formatters: {
    level: (label) => ({ level: label }),
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});

