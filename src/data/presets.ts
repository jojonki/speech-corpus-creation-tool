import type { CorpusItem } from '../types/corpus';

export interface PresetPack {
  id: string;
  name: string;
  description: string;
  lang: 'ja-JP' | 'en-US';
  items: Omit<CorpusItem, 'status'>[];
}

export const PRESET_PACKS: PresetPack[] = [
  {
    id: 'ja-agent',
    name: 'AIエージェントへの指示（16文）',
    description: 'コーディング・業務・対話でAIエージェントに話しかける想定の短い指示文',
    lang: 'ja-JP',
    items: [
      { id: 'AGT_0001', text: 'リポジトリの最新の変更をプルしてください。', reading: 'りぽじとりのさいしんのへんこうをぷるしてください', category: '開発' },
      { id: 'AGT_0002', text: 'このエラーの原因を調べて、修正案を出して。', reading: 'このえらーのげんいんをしらべて しゅうせいあんをだして', category: '開発' },
      { id: 'AGT_0003', text: 'テストを全部実行して、失敗したものだけ教えて。', reading: 'てすとをぜんぶじっこうして しっぱいしたものだけおしえて', category: '開発' },
      { id: 'AGT_0004', text: 'この関数をもっと読みやすくリファクタリングして。', reading: 'このかんすうをもっとよみやすくりふぁくたりんぐして', category: '開発' },
      { id: 'AGT_0005', text: '変更内容をまとめてコミットしておいて。', reading: 'へんこうないようをまとめてこみっとしておいて', category: '開発' },
      { id: 'AGT_0006', text: 'プルリクエストを作って、レビューを依頼してください。', reading: 'ぷるりくえすとをつくって れびゅーをいらいしてください', category: '開発' },
      { id: 'AGT_0007', text: '開発サーバーを起動して、画面を確認して。', reading: 'かいはつさーばーをきどうして がめんをかくにんして', category: '開発' },
      { id: 'AGT_0008', text: '昨日の会議の議事録を三行で要約して。', reading: 'きのうのかいぎのぎじろくをさんぎょうでようやくして', category: '業務' },
      { id: 'AGT_0009', text: '来週の火曜日の午後に打ち合わせを入れておいて。', reading: 'らいしゅうのかようびのごごにうちあわせをいれておいて', category: '業務' },
      { id: 'AGT_0010', text: 'このメールに丁寧な返信の下書きを作って。', reading: 'このめーるにていねいなへんしんのしたがきをつくって', category: '業務' },
      { id: 'AGT_0011', text: '売上データをグラフにして、傾向を説明して。', reading: 'うりあげでーたをぐらふにして けいこうをせつめいして', category: '業務' },
      { id: 'AGT_0012', text: 'この資料を英語に翻訳してください。', reading: 'このしりょうをえいごにほんやくしてください', category: '業務' },
      { id: 'AGT_0013', text: 'ちょっと待って、今の作業はいったん止めて。', reading: 'ちょっとまって いまのさぎょうはいったんとめて', category: '対話' },
      { id: 'AGT_0014', text: 'さっきの案のほうがいいから、元に戻して。', reading: 'さっきのあんのほうがいいから もとにもどして', category: '対話' },
      { id: 'AGT_0015', text: 'その方針で進めていいよ。終わったら教えて。', reading: 'そのほうしんですすめていいよ おわったらおしえて', category: '対話' },
      { id: 'AGT_0016', text: 'ほかに確認しておくべきことはある？', reading: 'ほかにかくにんしておくべきことはある', category: '対話' },
    ],
  },
  {
    id: 'ja-starter',
    name: '日本語 基本収録セット（12文）',
    description: '音素バランス・日常会話・疑問文・感嘆文をまんべんなく含むスターター原稿',
    lang: 'ja-JP',
    items: [
      {
        id: 'JP_0001',
        text: 'おはようございます。今日も良い天気ですね。',
        reading: 'おはようございます きょうもよいてんきですね',
        category: '挨拶',
        note: '明るく自然なトーンで',
      },
      {
        id: 'JP_0002',
        text: '駅前のカフェで温かいコーヒーを飲みました。',
        reading: 'えきまえのかふぇであたたかいこーひーをのみました',
        category: '日常',
      },
      {
        id: 'JP_0003',
        text: '明日の会議は午後二時から始まります。',
        reading: 'あしたのかいぎはごごにじからはじまります',
        category: 'ビジネス',
      },
      {
        id: 'JP_0004',
        text: 'この資料の内容を確認していただけますか？',
        reading: 'このしりょうのないようをかくにんしていただけますか',
        category: '疑問',
        note: '語尾を自然に上げる',
      },
      {
        id: 'JP_0005',
        text: '静かな図書館で新しい小説を読み終えました。',
        reading: 'しずかなとしょかんであたらしいしょうせつをよみおえました',
        category: '朗読',
      },
      {
        id: 'JP_0006',
        text: 'すごい！こんなに早く完成するなんて驚きです。',
        reading: 'すごい こんなにはやくかんせいするなんておどろきです',
        category: '感情',
        note: '少し驚きを込めて',
      },
      {
        id: 'JP_0007',
        text: '音声データを保存するフォルダを選択してください。',
        reading: 'おんせいでーたをほぞんするふぉるだをせんたくしてください',
        category: 'システム',
      },
      {
        id: 'JP_0008',
        text: '赤いリンゴと青い空のコントラストが鮮やかだ。',
        reading: 'あかいりんごをあおいそらのこんとらすとがあざやかだ',
        category: '音素バランス',
      },
      {
        id: 'JP_0009',
        text: '少し雨が降ってきたので、傘をさして歩きました。',
        reading: 'すこしあめがふってきたので かさをさしてあるきました',
        category: '日常',
      },
      {
        id: 'JP_0010',
        text: 'パスワードは八文字以上の英数字で設定してください。',
        reading: 'ぱすわーどははちもじいじょうのえいすうじでせっていしてください',
        category: 'システム',
      },
      {
        id: 'JP_0011',
        text: '夜空に輝く満天の星を眺めながら深呼吸した。',
        reading: 'よぞらにかがやくまんてんのほしをながめながらしんこきゅうした',
        category: '朗読',
      },
      {
        id: 'JP_0012',
        text: 'ご協力いただき、本当にありがとうございました。',
        reading: 'ごきょうりょくいただき ほんとうにありがとうございました',
        category: '挨拶',
      },
    ],
  },
  {
    id: 'ja-voice-assistant',
    name: '音声アシスタント・コマンド（8文）',
    description: 'スマートスピーカーや対話AI向けの短いコマンド・応答文',
    lang: 'ja-JP',
    items: [
      { id: 'CMD_0001', text: '今日の東京の天気を教えて。', reading: 'きょうのとうきょうのてんきをおしえて', category: 'コマンド' },
      { id: 'CMD_0002', text: 'タイマーを三分にセットして。', reading: 'たいまーをさんぷんにせっとして', category: 'コマンド' },
      { id: 'CMD_0003', text: 'リビングの電気をつけてください。', reading: 'りびんぐのでんきをつけてください', category: 'コマンド' },
      { id: 'CMD_0004', text: '次の曲へスキップして。', reading: 'つぎのきょくへすきっぷして', category: 'コマンド' },
      { id: 'CMD_0005', text: 'はい、かしこまりました。', reading: 'はい かしこまりました', category: '応答' },
      { id: 'CMD_0006', text: 'もう一度お話しいただけますか？', reading: 'もういちどおはなしいただけますか', category: '応答' },
      { id: 'CMD_0007', text: '予定をカレンダーに追加しました。', reading: 'よていをかれんだーについかしました', category: '応答' },
      { id: 'CMD_0008', text: '設定を変更しました。他にご用件はありますか？', reading: 'せっていをへんこうしました ほかにごようけんはありますか', category: '応答' },
    ],
  },
  {
    id: 'en-starter',
    name: 'English Short Sentences (6 items)',
    description: 'Short English sentences for TTS / ASR corpus testing',
    lang: 'en-US',
    items: [
      { id: 'EN_0001', text: 'Good morning, how are you doing today?', category: 'Greeting' },
      { id: 'EN_0002', text: 'The quick brown fox jumps over the lazy dog.', category: 'Pangram' },
      { id: 'EN_0003', text: 'Please save the recording to your local folder.', category: 'System' },
      { id: 'EN_0004', text: 'She sells seashells by the seashore.', category: 'Articulation' },
      { id: 'EN_0005', text: 'Our next meeting starts at two o clock sharp.', category: 'Business' },
      { id: 'EN_0006', text: 'Thank you very much for your patience and help.', category: 'Greeting' },
    ],
  },
];

/** Bump to force a one-time reset of saved projects to the default script. */
export const DEFAULT_SCRIPT_VERSION = 2;
