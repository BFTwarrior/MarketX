import { ZH_LEGACY_COPY_A_TO_H } from "./zhLegacyCopyAtoH";
import { ZH_LEGACY_COPY_I_TO_P } from "./zhLegacyCopyItoP";
import { ZH_LEGACY_COPY_Q_TO_Z } from "./zhLegacyCopyQtoZ";
import { ZH_ALERT_COPY } from "./alertCopy";

export const ZH_UI_COPY: Readonly<Record<string, string>> = {
  "This feature requires a backend connection.": "此功能需要连接后端服务。",
  ...ZH_LEGACY_COPY_A_TO_H,
  ...ZH_LEGACY_COPY_I_TO_P,
  ...ZH_LEGACY_COPY_Q_TO_Z,
  ...ZH_ALERT_COPY,
};
