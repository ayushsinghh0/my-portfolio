import { stageRun } from "@/lib/stage-engine";
import { serve } from "@/lib/stage-worker";
import { bloomStage } from "@/lib/scenes/bloom";

serve(stageRun(bloomStage));
