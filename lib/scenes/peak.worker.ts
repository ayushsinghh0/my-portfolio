import { serveStage } from "@/lib/stage-worker";
import { peakStage } from "@/lib/scenes/peak";

serveStage(peakStage);
