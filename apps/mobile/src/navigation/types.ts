import type { NavigatorScreenParams } from '@react-navigation/native';

export type AajStackParamList = {
  AajMain: undefined;
  Slip: { settlementId: string };
};

export type HisaabStackParamList = {
  HisaabMain: undefined;
  Verify: { slip?: string; slipNo?: string; code?: string } | undefined;
  SelfTest: undefined;
};

export type RootTabParamList = {
  AajTab: NavigatorScreenParams<AajStackParamList>;
  KhataTab: { farmerId?: string } | undefined;
  DarTab: undefined;
  HisaabTab: NavigatorScreenParams<HisaabStackParamList>;
};
