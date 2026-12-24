import { stageRun } from "@/lib/stage-engine";
import { serve } from "@/lib/stage-worker";
import { roadStage } from "@/lib/scenes/road";

serve(stageRun(roadStage));
