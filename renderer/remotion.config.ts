// Remotion Studio (npm run studio) sees the app's chart code the same way the bundle does.
import { Config } from "@remotion/cli/config";
import { withSharedCharts } from "./scripts/common.mjs";

Config.overrideWebpackConfig(withSharedCharts);
