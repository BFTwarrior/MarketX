import type { AppLanguage } from "./localization";

type TradeEntryCopy = {
  practice: string;
  simulator: string;
  simulatorDescription: string;
  replay: string;
  replayDescription: string;
  broker: string;
  workbench: string;
  workbenchDescription: string;
};

export const tradeEntryCopy: Record<AppLanguage, TradeEntryCopy> = {
  en: {
    practice: "Practice trading",
    simulator: "Simulated trading",
    simulatorDescription: "Practice with a virtual balance and live market data.",
    replay: "Historical replay",
    replayDescription: "Open the replay controls to choose a period to practice.",
    broker: "Broker execution",
    workbench: "MT5 workbench",
    workbenchDescription: "Manage MT5 accounts, positions and copy trading.",
  },
  zh: {
    practice: "交易练习",
    simulator: "模拟交易",
    simulatorDescription: "使用虚拟资金和实时行情练习。",
    replay: "历史回放",
    replayDescription: "打开回放工具，选择历史行情进行练习。",
    broker: "经纪商交易",
    workbench: "MT5 工作台",
    workbenchDescription: "管理 MT5 账户、持仓和跟单。",
  },
  "zh-TW": {
    practice: "交易練習",
    simulator: "模擬交易",
    simulatorDescription: "使用虛擬資金和即時行情練習。",
    replay: "歷史回放",
    replayDescription: "開啟回放工具，選擇歷史行情進行練習。",
    broker: "券商交易",
    workbench: "MT5 工作台",
    workbenchDescription: "管理 MT5 帳戶、持倉和跟單。",
  },
  ja: {
    practice: "取引の練習",
    simulator: "シミュレーション取引",
    simulatorDescription: "仮想資金とリアルタイムの市場データで練習できます。",
    replay: "過去データのリプレイ",
    replayDescription: "リプレイツールを開き、練習する期間を選択します。",
    broker: "ブローカー取引",
    workbench: "MT5 ワークスペース",
    workbenchDescription: "MT5 口座、ポジション、コピー取引を管理します。",
  },
  ko: {
    practice: "거래 연습",
    simulator: "모의 거래",
    simulatorDescription: "가상 잔고와 실시간 시세로 연습할 수 있습니다.",
    replay: "과거 데이터 리플레이",
    replayDescription: "리플레이 제어를 열고 연습할 기간을 선택하세요.",
    broker: "브로커 주문 실행",
    workbench: "MT5 작업 공간",
    workbenchDescription: "MT5 계정, 포지션 및 카피 트레이딩을 관리합니다.",
  },
  vi: {
    practice: "Luyện tập giao dịch",
    simulator: "Giao dịch mô phỏng",
    simulatorDescription: "Luyện tập với số dư ảo và dữ liệu thị trường trực tiếp.",
    replay: "Phát lại dữ liệu quá khứ",
    replayDescription: "Mở công cụ phát lại để chọn giai đoạn luyện tập.",
    broker: "Giao dịch qua nhà môi giới",
    workbench: "Không gian làm việc MT5",
    workbenchDescription: "Quản lý tài khoản MT5, vị thế và sao chép giao dịch.",
  },
};
