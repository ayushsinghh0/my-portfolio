import { stageRun } from "@/lib/stage-engine";
import { serve } from "@/lib/stage-worker";
import { hillStage } from "@/lib/scenes/hill";

serve(stageRun(hillStage));
