import { stageRun } from "@/lib/stage-engine";
import { serve } from "@/lib/stage-worker";
import { valleyStage } from "@/lib/scenes/valley";

serve(stageRun(valleyStage));
