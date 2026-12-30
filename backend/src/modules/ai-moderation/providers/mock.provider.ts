import {
  classifyRiskScore,
  DEFAULT_AI_MODERATION_CONFIG,
  type AiModerationProvider,
  type ModerationInput,
  type ModerationVerdict,
} from '../ai-moderation.types.js';

const HIGH_RISK_KEYWORDS = [
  'khỏa thân',
  'khiêu dâm',
  'nsfw',
  'xxx',
  'lừa đảo',
  'chuyển khoản',
  'cá độ',
  'cờ bạc',
  'bán dâm',
  'ma túy',
];

const REVIEW_KEYWORDS = [
  'zalo',
  'telegram',
  'fb.com',
  'http://',
  'https://',
  'inbox',
  'giá rẻ',
  'tuyển dụng',
];

export class MockModerationProvider implements AiModerationProvider {
  public readonly name = 'mock';
  public readonly model = 'mock-heuristic-v1';
  // Keyword matching misreads context ("không thích cờ bạc") and ignores images.
  public readonly advisoryOnly = true;

  async analyzeProfile(input: ModerationInput): Promise<ModerationVerdict> {
    const profileText = [input.displayName, input.bio].join('\n').toLowerCase();
    const categories: string[] = [];
    let riskScore = 0.05;
    let summary = 'Nội dung phù hợp với tiêu chuẩn cộng đồng.';

    const highHit = HIGH_RISK_KEYWORDS.find((kw) => profileText.includes(kw));
    if (highHit) {
      riskScore = 0.92;
      categories.push('SCAM', 'ILLEGAL_CONTENT');
      summary = `Phát hiện từ khóa vi phạm nghiêm trọng ("${highHit}") trong hồ sơ.`;
    } else {
      const reviewHit = REVIEW_KEYWORDS.find((kw) => profileText.includes(kw));
      if (reviewHit) {
        riskScore = 0.58;
        categories.push('SPAM', 'PII_LEAK');
        summary = `Phát hiện dấu hiệu quảng cáo hoặc liên kết ngoài ("${reviewHit}"), cần kiểm duyệt viên xem xét.`;
      }
    }

    return {
      decision: classifyRiskScore(riskScore, DEFAULT_AI_MODERATION_CONFIG),
      riskScore,
      categories,
      summary,
      provider: this.name,
      model: this.model,
    };
  }
}
