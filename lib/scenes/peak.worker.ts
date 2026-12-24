import { stageRun } from "@/lib/stage-engine";
import { serve } from "@/lib/stage-worker";
import { peakStage } from "@/lib/scenes/peak";

serve(stageRun(peakStage));
