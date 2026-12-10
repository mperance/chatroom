/* 《脑力守护者：知识卡牌对决》广东省佛山市课程标准 · 40 单元英语词库（4 阶段 × 10 单元 × 10 词 = 400 词条）
 * 参考佛山小学低段启蒙 / 广东开心版 & 人教 PEP 3-6 年级 / 佛山初中外研版 FLTRP & 广东中考高频词
 * 5 大英语战术流派打法：
 *   - shard_strike : 速译叠片（快速问答稳叠词汇碎片）
 *   - spell_pierce : 拼写破甲（字母补全/拼写辨析，持有≥2碎片触发破盾真伤）
 *   - vocab_guard  : 词韵守护（回血/筑盾+叠碎片，稳健发育保终结技）
 *   - context_echo : 语境共鸣（情景例句填空，持有≥3碎片触发回能+1）
 *   - tense_storm  : 时态风暴（动词变形/中考短语，每层碎片额外+3共鸣伤）
 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});
  KD.BANKS = KD.BANKS || {};

  function w(word, cn, pos, phonetic, sentence, extra) {
    return Object.assign(
      { w: word, cn, pos, phonetic, sentence },
      extra || {}
    );
  }

  function v(word, cn, phonetic, third, past, ing, pp, sentence) {
    return { w: word, cn, pos: 'v.', phonetic, third, past, ing, pp, sentence };
  }

  const FOSHAN_EN_UNITS = [
    // =========================================================================
    // 🌱 小学低段（1-2 年级 · 佛山小学英语启蒙 / 广东开心版预备）· 单元1 - 单元10
    // =========================================================================
    {
      unitKey: 'g12_u01', cardId: 'EN_G12_U01', grade: 'g12', unitNum: 1, unitLabel: '单元1',
      theme: '校园问候', curriculumRef: '佛山小学低段启蒙 · Unit 1',
      playStyle: 'shard_strike', rarity: 'common', cost: 1, action_type: 'attack', dmg: 12, shards: 1,
      art: 'assets/art_en_bolt.jpg',
      words: [
        w('hello', '你好', 'int.', '/həˈləʊ/', '____! Nice to meet you in our new school.'),
        w('goodbye', '再见', 'int.', '/ˌɡʊdˈbaɪ/', 'School is over. Say ____ to Miss Lin.'),
        w('teacher', '老师', 'n.', '/ˈtiːtʃə/', 'Our English ____ is very kind and patient.'),
        w('student', '学生', 'n.', '/ˈstjuːdnt/', 'I am a happy primary school ____ in Foshan.'),
        w('friend', '朋友', 'n.', '/frend/', 'Xiao Ming is my best ____ in class.'),
        w('name', '名字', 'n.', '/neɪm/', 'Hello! What is your ____?'),
        w('class', '班级；课堂', 'n.', '/klɑːs/', 'We listen carefully in English ____.'),
        w('morning', '早晨；上午', 'n.', '/ˈmɔːnɪŋ/', 'Good ____! The sun is shining bright.'),
        w('desk', '课桌', 'n.', '/desk/', 'Please put your storybook on the ____.'),
        w('chair', '椅子', 'n.', '/tʃeə/', 'Sit nicely on your ____ before class begins.')
      ]
    },
    {
      unitKey: 'g12_u02', cardId: 'EN_G12_U02', grade: 'g12', unitNum: 2, unitLabel: '单元2',
      theme: '文具百宝袋', curriculumRef: '佛山小学低段启蒙 · Unit 2',
      playStyle: 'spell_pierce', rarity: 'common', cost: 1, action_type: 'attack', dmg: 13, shards: 1,
      art: 'assets/art_en_bolt.jpg',
      words: [
        w('book', '书本', 'n.', '/bʊk/', 'Open your English ____ to page five.'),
        w('pencil', '铅笔', 'n.', '/ˈpensl/', 'I draw a little cat with my ____.'),
        w('ruler', '尺子', 'n.', '/ˈruːlə/', 'Use a ____ to draw a straight line.'),
        w('eraser', '橡皮擦', 'n.', '/ɪˈreɪzə/', 'May I borrow your ____ to fix this word?'),
        w('bag', '书包', 'n.', '/bæɡ/', 'Pack your school ____ before going to bed.'),
        w('pen', '钢笔', 'n.', '/pen/', 'My brother writes neatly with a blue ____.'),
        w('crayon', '蜡笔', 'n.', '/ˈkreɪən/', 'Color the rainbow with your bright ____.'),
        w('notebook', '笔记本', 'n.', '/ˈnəʊtbʊk/', 'Write the new English words in your ____.'),
        w('paper', '纸张', 'n.', '/ˈpeɪpə/', 'Fold this piece of ____ into a little boat.'),
        w('box', '盒子', 'n.', '/bɒks/', 'Keep all your pencils inside the pencil ____.')
      ]
    },
    {
      unitKey: 'g12_u03', cardId: 'EN_G12_U03', grade: 'g12', unitNum: 3, unitLabel: '单元3',
      theme: '五彩颜料盒', curriculumRef: '佛山小学低段启蒙 · Unit 3',
      playStyle: 'vocab_guard', rarity: 'common', cost: 1, action_type: 'shield', dmg: 15, shards: 1,
      art: 'assets/art_en_heal.jpg',
      words: [
        w('red', '红色的', 'adj.', '/red/', 'The Chinese lantern is bright ____.'),
        w('blue', '蓝色的', 'adj.', '/bluː/', 'Look up! The sky today is clear ____.'),
        w('green', '绿色的', 'adj.', '/ɡriːn/', 'Spring trees wear fresh ____ leaves.'),
        w('yellow', '黄色的', 'adj.', '/ˈjeləʊ/', 'The sweet banana is bright ____.'),
        w('orange', '橙色的', 'adj.', '/ˈɒrɪndʒ/', 'The autumn sunset turns warm ____.'),
        w('white', '白色的', 'adj.', '/waɪt/', 'Soft ____ clouds float across the sky.'),
        w('black', '黑色的', 'adj.', '/blæk/', 'The cute panda has ____ ears and eyes.'),
        w('pink', '粉红色的', 'adj.', '/pɪŋk/', 'The peach blossoms in spring are soft ____.'),
        w('purple', '紫色的', 'adj.', '/ˈpɜːpl/', 'Fresh grapes in the basket look ____.'),
        w('brown', '棕色的', 'adj.', '/braʊn/', 'The little wooden bear is dark ____.')
      ]
    },
    {
      unitKey: 'g12_u04', cardId: 'EN_G12_U04', grade: 'g12', unitNum: 4, unitLabel: '单元4',
      theme: '数字小魔法', curriculumRef: '佛山小学低段启蒙 · Unit 4',
      playStyle: 'shard_strike', rarity: 'common', cost: 1, action_type: 'attack', dmg: 13, shards: 1,
      art: 'assets/art_en_bolt.jpg',
      words: [
        w('one', '一', 'num.', '/wʌn/', 'There is ____ big sun in the sky.'),
        w('two', '二', 'num.', '/tuː/', 'A little bird has ____ lovely wings.'),
        w('three', '三', 'num.', '/θriː/', 'A triangle has ____ straight sides.'),
        w('four', '四', 'num.', '/fɔː/', 'There are ____ seasons in a year.'),
        w('five', '五', 'num.', '/faɪv/', 'Count the ____ fingers on one hand.'),
        w('six', '六', 'num.', '/sɪks/', 'Three plus three makes ____.'),
        w('seven', '七', 'num.', '/ˈsevn/', 'There are ____ days in a week.'),
        w('eight', '八', 'num.', '/eɪt/', 'A little octopus has ____ arms.'),
        w('nine', '九', 'num.', '/naɪn/', 'Ten minus one is ____.'),
        w('ten', '十', 'num.', '/ten/', 'We have ____ fingers on both hands.')
      ]
    },
    {
      unitKey: 'g12_u05', cardId: 'EN_G12_U05', grade: 'g12', unitNum: 5, unitLabel: '单元5',
      theme: '温馨小家庭', curriculumRef: '佛山小学低段启蒙 · Unit 5',
      playStyle: 'vocab_guard', rarity: 'rare', cost: 1, action_type: 'heal', dmg: 14, shards: 1,
      art: 'assets/art_en_heal.jpg',
      words: [
        w('father', '爸爸', 'n.', '/ˈfɑːðə/', 'My ____ plays basketball with me on Sunday.'),
        w('mother', '妈妈', 'n.', '/ˈmʌðə/', 'My ____ cooks warm soup for dinner.'),
        w('brother', '哥哥；弟弟', 'n.', '/ˈbrʌðə/', 'My little ____ likes building toy blocks.'),
        w('sister', '姐姐；妹妹', 'n.', '/ˈsɪstə/', 'My ____ reads picture books with me.'),
        w('grandpa', '爷爷；外公', 'n.', '/ˈɡrænpɑː/', '____ drinks Cantonese morning tea happily.'),
        w('grandma', '奶奶；外婆', 'n.', '/ˈɡrænmɑː/', '____ tells us old folk stories at night.'),
        w('family', '家庭；家人', 'n.', '/ˈfæməli/', 'I love my warm and happy ____.'),
        w('baby', '宝宝；婴儿', 'n.', '/ˈbeɪbi/', 'The smiling ____ is sleeping soundly.'),
        w('home', '家；家园', 'n.', '/həʊm/', 'Let us go ____ together after school.'),
        w('love', '爱；喜爱', 'v./n.', '/lʌv/', 'We ____ our parents and teachers very much.')
      ]
    },
    {
      unitKey: 'g12_u06', cardId: 'EN_G12_U06', grade: 'g12', unitNum: 6, unitLabel: '单元6',
      theme: '身体小卫士', curriculumRef: '佛山小学低段启蒙 · Unit 6',
      playStyle: 'spell_pierce', rarity: 'common', cost: 1, action_type: 'attack', dmg: 13, shards: 1,
      art: 'assets/art_en_bolt.jpg',
      words: [
        w('head', '头', 'n.', '/hed/', 'Nod your ____ when you agree.'),
        w('face', '脸', 'n.', '/feɪs/', 'Wash your ____ with clean water every morning.'),
        w('eye', '眼睛', 'n.', '/aɪ/', 'Protect each ____ when reading books.'),
        w('ear', '耳朵', 'n.', '/ɪə/', 'Listen to the sweet music with your ____.'),
        w('nose', '鼻子', 'n.', '/nəʊz/', 'Smell the fresh flowers with your ____.'),
        w('mouth', '嘴巴', 'n.', '/maʊθ/', 'Open your ____ and read English aloud.'),
        w('hand', '手', 'n.', '/hænd/', 'Raise your ____ before answering in class.'),
        w('arm', '手臂', 'n.', '/ɑːm/', 'Wave your ____ to say hello to friends.'),
        w('leg', '腿', 'n.', '/leɡ/', 'Stretch each ____ before running on the track.'),
        w('foot', '脚', 'n.', '/fʊt/', 'Kick the soccer ball with your right ____.')
      ]
    },
    {
      unitKey: 'g12_u07', cardId: 'EN_G12_U07', grade: 'g12', unitNum: 7, unitLabel: '单元7',
      theme: '萌宠动物园', curriculumRef: '佛山小学低段启蒙 · Unit 7',
      playStyle: 'context_echo', rarity: 'rare', cost: 2, action_type: 'attack', dmg: 22, shards: 2,
      art: 'assets/art_en_storm.jpg',
      words: [
        w('cat', '猫', 'n.', '/kæt/', 'The fluffy ____ likes napping in the sun.'),
        w('dog', '狗', 'n.', '/dɒɡ/', 'Our friendly ____ wags its tail happily.'),
        w('bird', '小鸟', 'n.', '/bɜːd/', 'A little ____ is singing in the tree.'),
        w('fish', '鱼', 'n.', '/fɪʃ/', 'A golden ____ swims freely in the pond.'),
        w('duck', '鸭子', 'n.', '/dʌk/', 'The yellow ____ says quack near the river.'),
        w('panda', '大熊猫', 'n.', '/ˈpændə/', 'The cute ____ loves eating fresh bamboo.'),
        w('monkey', '猴子', 'n.', '/ˈmʌŋki/', 'The clever ____ climbs up the tree fast.'),
        w('tiger', '老虎', 'n.', '/ˈtaɪɡə/', 'The strong ____ walks quietly in the forest.'),
        w('rabbit', '兔子', 'n.', '/ˈræbɪt/', 'The white ____ has two very long ears.'),
        w('bear', '熊', 'n.', '/beə/', 'The brown ____ loves sweet honey very much.')
      ]
    },
    {
      unitKey: 'g12_u08', cardId: 'EN_G12_U08', grade: 'g12', unitNum: 8, unitLabel: '单元8',
      theme: '果园甜滋味', curriculumRef: '佛山小学低段启蒙 · Unit 8',
      playStyle: 'shard_strike', rarity: 'rare', cost: 1, action_type: 'attack', dmg: 14, shards: 1,
      art: 'assets/art_en_bolt.jpg',
      words: [
        w('apple', '苹果', 'n.', '/ˈæpl/', 'An ____ a day keeps the doctor away.'),
        w('banana', '香蕉', 'n.', '/bəˈnɑːnə/', 'The little monkey holds a yellow ____.'),
        w('pear', '梨', 'n.', '/peə/', 'This juicy ____ tastes sweet and cool.'),
        w('grape', '葡萄', 'n.', '/ɡreɪp/', 'Each purple ____ is small and sweet.'),
        w('peach', '桃子', 'n.', '/piːtʃ/', 'A pink ____ grows in the warm orchard.'),
        w('lemon', '柠檬', 'n.', '/ˈlemən/', 'We make iced ____ tea in summer.'),
        w('melon', '甜瓜；瓜', 'n.', '/ˈmelən/', 'Share a slice of cool ____ on hot days.'),
        w('mango', '芒果', 'n.', '/ˈmæŋɡəʊ/', 'Guangdong produces sweet golden ____ in summer.'),
        w('cherry', '樱桃', 'n.', '/ˈtʃeri/', 'Put a bright red ____ on top of the cake.'),
        w('fruit', '水果', 'n.', '/fruːt/', 'Eating fresh ____ every day makes us strong.')
      ]
    },
    {
      unitKey: 'g12_u09', cardId: 'EN_G12_U09', grade: 'g12', unitNum: 9, unitLabel: '单元9',
      theme: '美食与饮品', curriculumRef: '佛山小学低段启蒙 · Unit 9',
      playStyle: 'vocab_guard', rarity: 'rare', cost: 2, action_type: 'heal_shield', dmg: 24, shards: 2,
      art: 'assets/art_en_heal.jpg',
      words: [
        w('water', '水', 'n.', '/ˈwɔːtə/', 'Drink plenty of clean ____ after sports.'),
        w('milk', '牛奶', 'n.', '/mɪlk/', 'A warm glass of ____ helps you grow tall.'),
        w('juice', '果汁', 'n.', '/dʒuːs/', 'Would you like some fresh orange ____?'),
        w('bread', '面包', 'n.', '/bred/', 'I have soft ____ and jam for breakfast.'),
        w('cake', '蛋糕', 'n.', '/keɪk/', 'Happy birthday! Let us cut the ____.'),
        w('egg', '鸡蛋', 'n.', '/eɡ/', 'I eat a boiled ____ every morning.'),
        w('rice', '米饭', 'n.', '/raɪs/', 'We eat steamed ____ with tasty dishes.'),
        w('noodle', '面条', 'n.', '/ˈnuːdl/', 'Foshan wonton ____ soup smells wonderful!'),
        w('soup', '汤', 'n.', '/suːp/', 'Guangdong families love drinking warm ____.'),
        w('tea', '茶', 'n.', '/tiː/', 'Grandpa pours hot jasmine ____ into cups.')
      ]
    },
    {
      unitKey: 'g12_u10', cardId: 'EN_G12_U10', grade: 'g12', unitNum: 10, unitLabel: '单元10',
      theme: '玩具与自然', curriculumRef: '佛山小学低段启蒙 · Unit 10',
      playStyle: 'context_echo', rarity: 'epic', cost: 2, action_type: 'attack', dmg: 24, shards: 2,
      art: 'assets/art_en_storm.jpg',
      words: [
        w('sun', '太阳', 'n.', '/sʌn/', 'The warm ____ rises in the east.'),
        w('moon', '月亮', 'n.', '/muːn/', 'The round ____ glows brightly at night.'),
        w('star', '星星', 'n.', '/stɑː/', 'A tiny ____ twinkles high in the sky.'),
        w('tree', '大树', 'n.', '/triː/', 'We rest under the cool banyan ____.'),
        w('flower', '花朵', 'n.', '/ˈflaʊə/', 'A butterfly lands on the red ____.'),
        w('ball', '球', 'n.', '/bɔːl/', 'Pass the ____ to your teammate quickly!'),
        w('kite', '风筝', 'n.', '/kaɪt/', 'We fly a colorful ____ in the spring park.'),
        w('doll', '玩偶', 'n.', '/dɒl/', 'The little girl hugs her cute cloth ____.'),
        w('toy', '玩具', 'n.', '/tɔɪ/', 'Put every ____ back in the basket after play.'),
        w('bike', '自行车', 'n.', '/baɪk/', 'I ride my ____ along the green park path.')
      ]
    },

    // =========================================================================
    // 📘 小学中段（3-4 年级 · 佛山小学 PEP 人教版 / 广东开心版 3-4 年级）· 单元1 - 单元10
    // =========================================================================
    {
      unitKey: 'g34_u01', cardId: 'EN_G34_U01', grade: 'g34', unitNum: 1, unitLabel: '单元1',
      theme: '教室与校园', curriculumRef: 'PEP四年级上 Unit 1 · 佛山中段',
      playStyle: 'shard_strike', rarity: 'common', cost: 1, action_type: 'attack', dmg: 16, shards: 1,
      art: 'assets/art_en_bolt.jpg',
      words: [
        w('classroom', '教室', 'n.', '/ˈklɑːsruːm/', 'Our ____ is clean, bright, and spacious.'),
        w('blackboard', '黑板', 'n.', '/ˈblækbɔːd/', 'Look at the math formula on the ____.'),
        w('window', '窗户', 'n.', '/ˈwɪndəʊ/', 'Please open the ____ to let fresh air in.'),
        w('light', '电灯；光线', 'n.', '/laɪt/', 'Turn off the ____ when leaving the room.'),
        w('library', '图书馆', 'n.', '/ˈlaɪbrəri/', 'We keep quiet and read in the ____.'),
        w('playground', '操场', 'n.', '/ˈpleɪɡraʊnd/', 'Students run and play games on the ____.'),
        w('computer', '电脑', 'n.', '/kəmˈpjuːtə/', 'We practice typing in the ____ room.'),
        w('floor', '地板', 'n.', '/flɔː/', 'Let us sweep the ____ together after class.'),
        w('wall', '墙壁', 'n.', '/wɔːl/', 'Our watercolor paintings hang on the ____.'),
        w('picture', '图画；照片', 'n.', '/ˈpɪktʃə/', 'She painted a lovely ____ of spring.')
      ]
    },
    {
      unitKey: 'g34_u02', cardId: 'EN_G34_U02', grade: 'g34', unitNum: 2, unitLabel: '单元2',
      theme: '学科与课程', curriculumRef: 'PEP四年级上 Unit 2 · 佛山中段',
      playStyle: 'spell_pierce', rarity: 'common', cost: 1, action_type: 'attack', dmg: 16, shards: 1,
      art: 'assets/art_en_bolt.jpg',
      words: [
        w('maths', '数学', 'n.', '/mæθs/', 'Solving ____ puzzles trains our logical thinking.'),
        w('Chinese', '语文；中文', 'n.', '/ˌtʃaɪˈniːz/', 'We recite Tang poems in ____ class.'),
        w('English', '英语', 'n.', '/ˈɪŋɡlɪʃ/', 'Speaking ____ loudly builds our confidence.'),
        w('music', '音乐', 'n.', '/ˈmjuːzɪk/', 'We sing cheerful songs in the ____ room.'),
        w('art', '美术；艺术', 'n.', '/ɑːt/', 'We love watercolor painting in ____ class.'),
        w('science', '科学', 'n.', '/ˈsaɪəns/', 'Today we do a fun experiment in ____ class.'),
        w('story', '故事', 'n.', '/ˈstɔːri/', 'The teacher told an inspiring hero ____.'),
        w('homework', '家庭作业', 'n.', '/ˈhəʊmwɜːk/', 'Finish your ____ carefully before watching TV.'),
        w('test', '测验；考试', 'n.', '/test/', 'Good review helps you ace the spelling ____.'),
        w('lesson', '一节课；课程', 'n.', '/ˈlesn/', 'Our first ____ begins at eight o clock.')
      ]
    },
    {
      unitKey: 'g34_u03', cardId: 'EN_G34_U03', grade: 'g34', unitNum: 3, unitLabel: '单元3',
      theme: '居家与房间', curriculumRef: 'PEP四年级上 Unit 4 · 佛山中段',
      playStyle: 'vocab_guard', rarity: 'common', cost: 1, action_type: 'shield', dmg: 18, shards: 1,
      art: 'assets/art_en_heal.jpg',
      words: [
        w('bedroom', '卧室', 'n.', '/ˈbedruːm/', 'I keep my ____ tidy and clean every day.'),
        w('kitchen', '厨房', 'n.', '/ˈkɪtʃɪn/', 'Dad is making tasty dumplings in the ____.'),
        w('bathroom', '浴室；洗手间', 'n.', '/ˈbɑːθruːm/', 'Wash your hands in the ____ before dinner.'),
        w('study', '书房', 'n.', '/ˈstʌdi/', 'Hundreds of books fill our quiet ____.'),
        w('sofa', '沙发', 'n.', '/ˈsəʊfə/', 'Grandpa sits on the soft ____ reading news.'),
        w('table', '餐桌；桌子', 'n.', '/ˈteɪbl/', 'Set the bowls and chopsticks on the ____.'),
        w('phone', '电话', 'n.', '/fəʊn/', 'Answer the ____ politely when it rings.'),
        w('fridge', '冰箱', 'n.', '/frɪdʒ/', 'Keep the cold milk fresh inside the ____.'),
        w('bed', '床', 'n.', '/bed/', 'Make your ____ right after waking up.'),
        w('key', '钥匙', 'n.', '/kiː/', 'Do not forget to take your house ____.')
      ]
    },
    {
      unitKey: 'g34_u04', cardId: 'EN_G34_U04', grade: 'g34', unitNum: 4, unitLabel: '单元4',
      theme: '天气与四季', curriculumRef: 'PEP四年级下 Unit 3 · 佛山中段',
      playStyle: 'context_echo', rarity: 'rare', cost: 2, action_type: 'attack', dmg: 27, shards: 2,
      art: 'assets/art_en_storm.jpg',
      words: [
        w('sunny', '晴朗的', 'adj.', '/ˈsʌni/', 'It is bright and ____ today, great for hiking!'),
        w('rainy', '下雨的', 'adj.', '/ˈreɪni/', 'Take an umbrella on a ____ afternoon in Foshan.'),
        w('windy', '刮风的', 'adj.', '/ˈwɪndi/', 'It is ____ enough to fly our dragon kite.'),
        w('cloudy', '多云的', 'adj.', '/ˈklaʊdi/', 'The sky looks ____ before the summer shower.'),
        w('snowy', '下雪的', 'adj.', '/ˈsnəʊi/', 'Children build snowmen on a ____ winter day.'),
        w('warm', '温暖的', 'adj.', '/wɔːm/', 'Spring brings ____ breezes and blooming flowers.'),
        w('cool', '凉爽的', 'adj.', '/kuːl/', 'Autumn evenings feel crisp and ____.'),
        w('spring', '春天', 'n.', '/sprɪŋ/', 'Green buds sprout everywhere in ____.'),
        w('summer', '夏天', 'n.', '/ˈsʌmə/', 'We love swimming during the hot ____.'),
        w('winter', '冬天', 'n.', '/ˈwɪntə/', 'Wear a thick coat when ____ arrives.')
      ]
    },
    {
      unitKey: 'g34_u05', cardId: 'EN_G34_U05', grade: 'g34', unitNum: 5, unitLabel: '单元5',
      theme: '衣橱与穿搭', curriculumRef: 'PEP四年级下 Unit 5 · 佛山中段',
      playStyle: 'spell_pierce', rarity: 'rare', cost: 1, action_type: 'attack', dmg: 17, shards: 1,
      art: 'assets/art_en_bolt.jpg',
      words: [
        w('shirt', '衬衫', 'n.', '/ʃɜːt/', 'He wears a neat white ____ to school.'),
        w('dress', '连衣裙', 'n.', '/dres/', 'She wore a pretty floral ____ to the party.'),
        w('skirt', '半身裙', 'n.', '/skɜːt/', 'The blue ____ matches her white blouse well.'),
        w('coat', '外套；大衣', 'n.', '/kəʊt/', 'Put on your warm ____ before going outside.'),
        w('jacket', '夹克衫', 'n.', '/ˈdʒækɪt/', 'This light sports ____ is great for autumn.'),
        w('sweater', '毛衣', 'n.', '/ˈswetə/', 'Grandma knitted a soft wool ____ for me.'),
        w('shorts', '短裤', 'n.', '/ʃɔːts/', 'We wear cool ____ in PE class during summer.'),
        w('socks', '袜子', 'n.', '/sɒks/', 'Put on a clean pair of cotton ____.'),
        w('shoes', '鞋子', 'n.', '/ʃuːz/', 'Tie your running ____ tightly before the race.'),
        w('hat', '帽子', 'n.', '/hæt/', 'Wear a sun ____ when playing outdoors.')
      ]
    },
    {
      unitKey: 'g34_u06', cardId: 'EN_G34_U06', grade: 'g34', unitNum: 6, unitLabel: '单元6',
      theme: '农场与蔬果', curriculumRef: 'PEP四年级下 Unit 4 · 佛山中段',
      playStyle: 'shard_strike', rarity: 'common', cost: 1, action_type: 'attack', dmg: 16, shards: 1,
      art: 'assets/art_en_bolt.jpg',
      words: [
        w('tomato', '西红柿', 'n.', '/təˈmɑːtəʊ/', 'Scrambled egg with ____ is my favorite dish.'),
        w('potato', '土豆', 'n.', '/pəˈteɪtəʊ/', 'Farmers dig fresh ____ from the rich soil.'),
        w('carrot', '胡萝卜', 'n.', '/ˈkærət/', 'The rabbit crunches a sweet orange ____.'),
        w('onion', '洋葱', 'n.', '/ˈʌnjən/', 'Cutting an ____ can sometimes make you cry.'),
        w('bean', '豆子', 'n.', '/biːn/', 'The green ____ vines climb high in the garden.'),
        w('horse', '马', 'n.', '/hɔːs/', 'A swift ____ runs freely across the grassland.'),
        w('cow', '奶牛', 'n.', '/kaʊ/', 'The gentle ____ gives us fresh milk every day.'),
        w('sheep', '绵羊', 'n.', '/ʃiːp/', 'Ten white ____ are eating grass on the hill.'),
        w('hen', '母鸡', 'n.', '/hen/', 'The little brown ____ lays eggs in the barn.'),
        w('farm', '农场', 'n.', '/fɑːm/', 'We visited an eco ____ in Shunde last weekend.')
      ]
    },
    {
      unitKey: 'g34_u07', cardId: 'EN_G34_U07', grade: 'g34', unitNum: 7, unitLabel: '单元7',
      theme: '每日作息表', curriculumRef: 'PEP四年级下 Unit 2 · 佛山中段',
      playStyle: 'vocab_guard', rarity: 'rare', cost: 2, action_type: 'heal_shield', dmg: 28, shards: 2,
      art: 'assets/art_en_heal.jpg',
      words: [
        w('breakfast', '早餐', 'n.', '/ˈbrekfəst/', 'Never skip ____ before coming to school.'),
        w('lunch', '午餐', 'n.', '/lʌntʃ/', 'We enjoy nutritious ____ at twelve o clock.'),
        w('dinner', '晚餐', 'n.', '/ˈdɪnə/', 'Our whole family chats happily over ____.'),
        w('clock', '时钟', 'n.', '/klɒk/', 'Look at the ____! It is time for English class.'),
        w('afternoon', '下午', 'n.', '/ˌɑːftəˈnuːn/', 'We have football practice this ____.'),
        w('evening', '傍晚；晚上', 'n.', '/ˈiːvnɪŋ/', 'We take a walk along the park in the ____.'),
        w('sleep', '睡觉', 'v./n.', '/sliːp/', 'Go to ____ early to stay full of energy.'),
        w('hurry', '匆忙；赶快', 'v./n.', '/ˈhʌri/', '____ up! The school bus is coming soon.'),
        w('ready', '准备好的', 'adj.', '/ˈredi/', 'Are you ____ for the knowledge card duel?'),
        w('early', '早的；提前', 'adv./adj.', '/ˈɜːli/', 'The ____ bird catches the worm.')
      ]
    },
    {
      unitKey: 'g34_u08', cardId: 'EN_G34_U08', grade: 'g34', unitNum: 8, unitLabel: '单元8',
      theme: '活力动作库', curriculumRef: '广东开心版中段 · 核心动词时态',
      playStyle: 'tense_storm', rarity: 'rare', cost: 2, action_type: 'attack', dmg: 28, shards: 2,
      art: 'assets/art_en_storm.jpg',
      words: [
        v('go', '去；前往', '/ɡəʊ/', 'goes', 'went', 'going', 'gone', 'Let us ____ to the science museum together.'),
        v('run', '奔跑', '/rʌn/', 'runs', 'ran', 'running', 'run', 'Athletes ____ swiftly around the track.'),
        v('swim', '游泳', '/swɪm/', 'swims', 'swam', 'swimming', 'swum', 'I love to ____ in the cool pool in summer.'),
        v('eat', '吃', '/iːt/', 'eats', 'ate', 'eating', 'eaten', 'We ____ fresh fruit and vegetables daily.'),
        v('read', '阅读', '/riːd/', 'reads', 'read', 'reading', 'read', 'I ____ a storybook for twenty minutes nightly.'),
        v('write', '书写', '/raɪt/', 'writes', 'wrote', 'writing', 'written', 'Please ____ your answer neatly on the card.'),
        v('sing', '唱歌', '/sɪŋ/', 'sings', 'sang', 'singing', 'sung', 'We ____ joyful songs at the school festival.'),
        v('dance', '跳舞', '/dɑːns/', 'dances', 'danced', 'dancing', 'danced', 'The lion performers ____ to the drum beat.'),
        v('jump', '跳跃', '/dʒʌmp/', 'jumps', 'jumped', 'jumping', 'jumped', 'How high can you ____ on the playground?'),
        v('play', '玩耍；演奏', '/pleɪ/', 'plays', 'played', 'playing', 'played', 'They ____ chess together during the break.')
      ]
    },
    {
      unitKey: 'g34_u09', cardId: 'EN_G34_U09', grade: 'g34', unitNum: 9, unitLabel: '单元9',
      theme: '山川与风物', curriculumRef: 'PEP中段拓展 · 自然地貌',
      playStyle: 'context_echo', rarity: 'rare', cost: 2, action_type: 'attack', dmg: 27, shards: 2,
      art: 'assets/art_en_storm.jpg',
      words: [
        w('river', '河流', 'n.', '/ˈrɪvə/', 'Boats sail calmly along the wide ____.'),
        w('mountain', '高山', 'n.', '/ˈmaʊntən/', 'Xiqiao ____ in Foshan has beautiful green trails.'),
        w('forest', '森林', 'n.', '/ˈfɒrɪst/', 'Many singing birds live deep in the ____.'),
        w('island', '岛屿', 'n.', '/ˈaɪlənd/', 'A peaceful green ____ sits in the middle of the lake.'),
        w('ocean', '海洋', 'n.', '/ˈəʊʃn/', 'Whales swim through the deep blue ____.'),
        w('cloud', '云朵', 'n.', '/klaʊd/', 'A white ____ shaped like a rabbit drifts by.'),
        w('rainbow', '彩虹', 'n.', '/ˈreɪnbəʊ/', 'A seven-color ____ appeared right after the rain.'),
        w('village', '村庄', 'n.', '/ˈvɪlɪdʒ/', 'Stone bridges connect the old water ____.'),
        w('bridge', '桥梁', 'n.', '/brɪdʒ/', 'Walk across the wooden ____ over the stream.'),
        w('lake', '湖泊', 'n.', '/leɪk/', 'Golden lanterns reflect on Qiandeng ____.')
      ]
    },
    {
      unitKey: 'g34_u10', cardId: 'EN_G34_U10', grade: 'g34', unitNum: 10, unitLabel: '单元10',
      theme: '生活实干动词', curriculumRef: 'PEP四年级综合 · 日常动词变形',
      playStyle: 'tense_storm', rarity: 'epic', cost: 2, action_type: 'attack', dmg: 30, shards: 2,
      art: 'assets/art_en_bolt.jpg',
      words: [
        v('buy', '购买', '/baɪ/', 'buys', 'bought', 'buying', 'bought', 'We ____ fresh flowers before Spring Festival.'),
        v('make', '制作', '/meɪk/', 'makes', 'made', 'making', 'made', 'Let us ____ paper lanterns in craft class.'),
        v('take', '拿；乘坐', '/teɪk/', 'takes', 'took', 'taking', 'taken', 'We ____ the subway to the city library.'),
        v('give', '给予', '/ɡɪv/', 'gives', 'gave', 'giving', 'given', 'Always ____ a helping hand to classmates.'),
        v('bring', '带来', '/brɪŋ/', 'brings', 'brought', 'bringing', 'brought', 'Remember to ____ your water bottle to PE class.'),
        v('draw', '绘画', '/drɔː/', 'draws', 'drew', 'drawing', 'drawn', 'She loves to ____ watercolor maps of castles.'),
        v('cook', '烹饪', '/kʊk/', 'cooks', 'cooked', 'cooking', 'cooked', 'Shunde chefs ____ world-famous Cantonese dishes.'),
        v('wash', '清洗', '/wɒʃ/', 'washes', 'washed', 'washing', 'washed', 'Always ____ fruit thoroughly before eating.'),
        v('clean', '打扫', '/kliːn/', 'cleans', 'cleaned', 'cleaning', 'cleaned', 'We ____ the classroom desks every Friday.'),
        v('study', '学习', '/ˈstʌdi/', 'studies', 'studied', 'studying', 'studied', 'We ____ math, Chinese, and English happily.')
      ]
    },

    // =========================================================================
    // 🔮 小学高段（5-6 年级 · 佛山小学 PEP 人教版 / 广东开心版 5-6 年级）· 单元1 - 单元10
    // =========================================================================
    {
      unitKey: 'g56_u01', cardId: 'EN_G56_U01', grade: 'g56', unitNum: 1, unitLabel: '单元1',
      theme: '性格与品质', curriculumRef: 'PEP五年级上 Unit 1 · 佛山高段',
      playStyle: 'shard_strike', rarity: 'common', cost: 1, action_type: 'attack', dmg: 19, shards: 2,
      art: 'assets/art_en_bolt.jpg',
      words: [
        w('polite', '有礼貌的', 'adj.', '/pəˈlaɪt/', 'A ____ student always says please and thank you.'),
        w('helpful', '乐于助人的', 'adj.', '/ˈhelpfl/', 'She is very ____ and often assists classmates.'),
        w('clever', '聪明的', 'adj.', '/ˈklevə/', 'That ____ boy solved the riddle in three seconds.'),
        w('shy', '害羞的', 'adj.', '/ʃaɪ/', 'Do not be ____; try reading aloud in English!'),
        w('strict', '严格的', 'adj.', '/strɪkt/', 'Our coach is ____ in training but warm at heart.'),
        w('funny', '风趣的', 'adj.', '/ˈfʌni/', 'His ____ story made the whole class laugh.'),
        w('friendly', '友好的', 'adj.', '/ˈfrendli/', 'Everyone in our class is warm and ____.'),
        w('honest', '诚实的', 'adj.', '/ˈɒnɪst/', 'An ____ person always keeps their promise.'),
        w('brave', '勇敢的', 'adj.', '/breɪv/', 'Be ____ when facing difficult challenges.'),
        w('patient', '有耐心的', 'adj.', '/ˈpeɪʃnt/', 'Learning a language needs ____ daily practice.')
      ]
    },
    {
      unitKey: 'g56_u02', cardId: 'EN_G56_U02', grade: 'g56', unitNum: 2, unitLabel: '单元2',
      theme: '健康与饮食', curriculumRef: 'PEP五年级上 Unit 3 · 佛山高段',
      playStyle: 'vocab_guard', rarity: 'rare', cost: 1, action_type: 'heal', dmg: 18, shards: 2,
      art: 'assets/art_en_heal.jpg',
      words: [
        w('fresh', '新鲜的', 'adj.', '/freʃ/', 'Morning market vegetables are crisp and ____.'),
        w('healthy', '健康的', 'adj.', '/ˈhelθi/', 'Good sleep and exercise keep us ____.'),
        w('delicious', '美味的', 'adj.', '/dɪˈlɪʃəs/', 'Double-skin milk pudding in Foshan is ____!'),
        w('sweet', '甜的', 'adj.', '/swiːt/', 'Ripe lychees in summer taste wonderfully ____.'),
        w('salty', '咸的', 'adj.', '/ˈsɔːlti/', 'Too much ____ food is not good for health.'),
        w('salad', '沙拉', 'n.', '/ˈsæləd/', 'I made a colorful fruit ____ for lunch.'),
        w('sandwich', '三明治', 'n.', '/ˈsænwɪtʃ/', 'She packed an egg ____ for the field trip.'),
        w('vegetable', '蔬菜', 'n.', '/ˈvedʒtəbl/', 'Eat at least one green ____ at every meal.'),
        w('thirsty', '口渴的', 'adj.', '/ˈθɜːsti/', 'I feel ____ after running two laps.'),
        w('hungry', '饥饿的', 'adj.', '/ˈhʌŋɡri/', 'After afternoon class, I am really ____.')
      ]
    },
    {
      unitKey: 'g56_u03', cardId: 'EN_G56_U03', grade: 'g56', unitNum: 3, unitLabel: '单元3',
      theme: '城市与问路', curriculumRef: 'PEP六年级上 Unit 1-2 · 佛山高段',
      playStyle: 'context_echo', rarity: 'rare', cost: 2, action_type: 'attack', dmg: 31, shards: 2,
      art: 'assets/art_en_storm.jpg',
      words: [
        w('museum', '博物馆', 'n.', '/mjuːˈziːəm/', 'We saw ancient pottery at the Zumiao ____.'),
        w('hospital', '医院', 'n.', '/ˈhɒspɪtl/', 'Turn left at the corner to reach the ____.'),
        w('cinema', '电影院', 'n.', '/ˈsɪnəmə/', 'Our family watched an animation at the ____.'),
        w('bookstore', '书店', 'n.', '/ˈbʊkstɔː/', 'I bought a poetry collection at the ____.'),
        w('crossing', '十字路口', 'n.', '/ˈkrɒsɪŋ/', 'Always wait for the green light at the ____.'),
        w('straight', '笔直地', 'adv.', '/streɪt/', 'Go ____ for five minutes and you will see it.'),
        w('subway', '地铁', 'n.', '/ˈsʌbweɪ/', 'Guangfo ____ connects Foshan and Guangzhou fast.'),
        w('traffic', '交通', 'n.', '/ˈtræfɪk/', 'Everyone must obey the ____ rules for safety.'),
        w('helmet', '头盔', 'n.', '/ˈhelmɪt/', 'Always wear a safety ____ when riding an e-bike.'),
        w('ferry', '渡轮', 'n.', '/ˈferi/', 'Passengers cross the Pearl River by ____.')
      ]
    },
    {
      unitKey: 'g56_u04', cardId: 'EN_G56_U04', grade: 'g56', unitNum: 4, unitLabel: '单元4',
      theme: '周末与计划', curriculumRef: 'PEP六年级上 Unit 3 · 佛山高段',
      playStyle: 'spell_pierce', rarity: 'rare', cost: 1, action_type: 'attack', dmg: 20, shards: 2,
      art: 'assets/art_en_bolt.jpg',
      words: [
        w('tomorrow', '明天', 'n./adv.', '/təˈmɒrəʊ/', 'We are going to plant trees ____ morning.'),
        w('tonight', '今晚', 'n./adv.', '/təˈnaɪt/', 'Look at the bright full moon ____!'),
        w('weekend', '周末', 'n.', '/ˌwiːkˈend/', 'What is your study plan for this ____?'),
        w('trip', '旅行', 'n.', '/trɪp/', 'Our autumn school ____ was unforgettable.'),
        w('picnic', '野餐', 'n.', '/ˈpɪknɪk/', 'We had a sunny ____ on the grass.'),
        w('dictionary', '词典', 'n.', '/ˈdɪkʃənri/', 'Look up new words in your English ____.'),
        w('postcard', '明信片', 'n.', '/ˈpəʊstkɑːd/', 'I sent a Foshan lion-dance ____ to my pen pal.'),
        w('comic', '漫画的；连环画', 'n./adj.', '/ˈkɒmɪk/', 'He likes reading science ____ books after class.'),
        w('visit', '拜访；参观', 'v.', '/ˈvɪzɪt/', 'Let us ____ our grandparents this Sunday.'),
        w('travel', '旅游；出行', 'v.', '/ˈtrævl/', 'High-speed trains make it easy to ____.')
      ]
    },
    {
      unitKey: 'g56_u05', cardId: 'EN_G56_U05', grade: 'g56', unitNum: 5, unitLabel: '单元5',
      theme: '职业与梦想', curriculumRef: 'PEP六年级上 Unit 5 · 佛山高段',
      playStyle: 'context_echo', rarity: 'rare', cost: 2, action_type: 'attack', dmg: 31, shards: 2,
      art: 'assets/art_en_storm.jpg',
      words: [
        w('scientist', '科学家', 'n.', '/ˈsaɪəntɪst/', 'My dream is to become a space ____.'),
        w('pilot', '飞行员', 'n.', '/ˈpaɪlət/', 'A ____ flies planes safely across the clouds.'),
        w('coach', '教练', 'n.', '/kəʊtʃ/', 'Our basketball ____ teaches great teamwork.'),
        w('reporter', '记者', 'n.', '/rɪˈpɔːtə/', 'The school ____ interviewed the math winner.'),
        w('fisherman', '渔民', 'n.', '/ˈfɪʃəmən/', 'The ____ sails out at sunrise every day.'),
        w('factory', '工厂', 'n.', '/ˈfæktri/', 'Modern smart robots work inside the ____.'),
        w('university', '大学', 'n.', '/ˌjuːnɪˈvɜːsəti/', 'Her elder sister studies robotics at ____.'),
        w('astronaut', '宇航员', 'n.', '/ˈæstrənɔːt/', 'The ____ waved from China Space Station.'),
        w('engineer', '工程师', 'n.', '/ˌendʒɪˈnɪə/', 'An ____ designs strong bridges and machines.'),
        w('writer', '作家', 'n.', '/ˈraɪtə/', 'The ____ creates magical stories for children.')
      ]
    },
    {
      unitKey: 'g56_u06', cardId: 'EN_G56_U06', grade: 'g56', unitNum: 6, unitLabel: '单元6',
      theme: '情绪与调适', curriculumRef: 'PEP六年级上 Unit 6 · 佛山高段',
      playStyle: 'vocab_guard', rarity: 'rare', cost: 2, action_type: 'heal_shield', dmg: 32, shards: 2,
      art: 'assets/art_en_heal.jpg',
      words: [
        w('angry', '生气的', 'adj.', '/ˈæŋɡri/', 'Take a deep breath when you feel ____.'),
        w('afraid', '害怕的', 'adj.', '/əˈfreɪd/', 'Do not be ____ of making mistakes while learning.'),
        w('worried', '担心的', 'adj.', '/ˈwʌrid/', 'Preparation helps you feel calm instead of ____.'),
        w('excited', '兴奋的', 'adj.', '/ɪkˈsaɪtɪd/', 'We are ____ about the upcoming sports meet!'),
        w('proud', '自豪的', 'adj.', '/praʊd/', 'Parents are ____ of your daily progress.'),
        w('breath', '呼吸', 'n.', '/breθ/', 'Take a slow deep ____ and focus on the question.'),
        w('exercise', '锻炼；练习', 'n./v.', '/ˈeksəsaɪz/', 'Daily morning ____ boosts memory and health.'),
        w('medicine', '药；医学', 'n.', '/ˈmedsn/', 'Follow the doctor advice and take your ____.'),
        w('fever', '发烧', 'n.', '/ˈfiːvə/', 'Drink warm water and rest if you have a ____.'),
        w('rest', '休息', 'n./v.', '/rest/', 'Take a short ____ for your eyes between classes.')
      ]
    },
    {
      unitKey: 'g56_u07', cardId: 'EN_G56_U07', grade: 'g56', unitNum: 7, unitLabel: '单元7',
      theme: '传统佳节韵', curriculumRef: 'PEP五年级下 Unit 3-4 · 佛山高段',
      playStyle: 'shard_strike', rarity: 'common', cost: 1, action_type: 'attack', dmg: 19, shards: 2,
      art: 'assets/art_en_bolt.jpg',
      words: [
        w('festival', '节日', 'n.', '/ˈfestɪvl/', 'Spring ____ is the biggest family reunion time.'),
        w('lantern', '灯笼', 'n.', '/ˈlæntən/', 'Glowing red ____ lights decorate Foshan streets.'),
        w('mooncake', '月饼', 'n.', '/ˈmuːnkeɪk/', 'Families share sweet ____ under the autumn moon.'),
        w('dragon', '龙', 'n.', '/ˈdræɡən/', 'Exciting ____ boat races splash across Foshan rivers!'),
        w('dumpling', '饺子', 'n.', '/ˈdʌmplɪŋ/', 'Everyone helps wrap tasty ____ on New Year Eve.'),
        w('autumn', '秋天', 'n.', '/ˈɔːtəm/', 'Mid-____ Festival celebrates harvest and reunion.'),
        w('celebrate', '庆祝', 'v.', '/ˈselɪbreɪt/', 'We ____ Teachers Day with handmade cards.'),
        w('riddle', '谜语', 'n.', '/ˈrɪdl/', 'Guessing a lantern ____ is super fun!'),
        w('holiday', '假期', 'n.', '/ˈhɒlədeɪ/', 'Plan reading and outdoor fun during the ____.'),
        w('tradition', '传统', 'n.', '/trəˈdɪʃn/', 'Respecting elders is a cherished Chinese ____.')
      ]
    },
    {
      unitKey: 'g56_u08', cardId: 'EN_G56_U08', grade: 'g56', unitNum: 8, unitLabel: '单元8',
      theme: '不规则动词A', curriculumRef: 'PEP六年级下 · 过去式核心表A',
      playStyle: 'tense_storm', rarity: 'epic', cost: 2, action_type: 'attack', dmg: 33, shards: 2,
      art: 'assets/art_en_storm.jpg',
      words: [
        v('begin', '开始', '/bɪˈɡɪn/', 'begins', 'began', 'beginning', 'begun', 'The card duel will ____ in three seconds!'),
        v('break', '打破；中断', '/breɪk/', 'breaks', 'broke', 'breaking', 'broken', 'Be careful not to ____ the glass beaker.'),
        v('catch', '抓住；赶上', '/kætʃ/', 'catches', 'caught', 'catching', 'caught', 'Run fast to ____ the morning bus.'),
        v('choose', '选择', '/tʃuːz/', 'chooses', 'chose', 'choosing', 'chosen', 'Please ____ the best card for this turn.'),
        v('drink', '喝；饮用', '/drɪŋk/', 'drinks', 'drank', 'drinking', 'drunk', 'Remember to ____ warm water in winter.'),
        v('fly', '飞翔', '/flaɪ/', 'flies', 'flew', 'flying', 'flown', 'Paper planes ____ smoothly across the yard.'),
        v('forget', '忘记', '/fəˈɡet/', 'forgets', 'forgot', 'forgetting', 'forgotten', 'Reviewing notes helps you never ____ key words.'),
        v('grow', '成长；种植', '/ɡrəʊ/', 'grows', 'grew', 'growing', 'grown', 'Sunflowers ____ tall facing the sunshine.'),
        v('keep', '保持；保存', '/kiːp/', 'keeps', 'kept', 'keeping', 'kept', '____ practicing and your English will shine!'),
        v('know', '知道；了解', '/nəʊ/', 'knows', 'knew', 'knowing', 'known', 'Do you ____ the history of Lingnan culture?')
      ]
    },
    {
      unitKey: 'g56_u09', cardId: 'EN_G56_U09', grade: 'g56', unitNum: 9, unitLabel: '单元9',
      theme: '不规则动词B', curriculumRef: 'PEP六年级下 · 过去式核心表B',
      playStyle: 'tense_storm', rarity: 'epic', cost: 2, action_type: 'attack', dmg: 34, shards: 2,
      art: 'assets/art_en_bolt.jpg',
      words: [
        v('speak', '说（语言）', '/spiːk/', 'speaks', 'spoke', 'speaking', 'spoken', 'Try to ____ English clearly with partners.'),
        v('teach', '教授；教导', '/tiːtʃ/', 'teaches', 'taught', 'teaching', 'taught', 'Our teachers ____ us how to think independently.'),
        v('wear', '穿着；佩戴', '/weə/', 'wears', 'wore', 'wearing', 'worn', 'Students ____ neat school uniforms on Monday.'),
        v('win', '赢得；获胜', '/wɪn/', 'wins', 'won', 'winning', 'won', 'Teamwork helps us ____ the quiz contest!'),
        v('find', '找到；发现', '/faɪnd/', 'finds', 'found', 'finding', 'found', 'Can you ____ the hidden clue in the text?'),
        v('feel', '感觉；觉得', '/fiːl/', 'feels', 'felt', 'feeling', 'felt', 'I ____ confident after finishing all exercises.'),
        v('hear', '听见', '/hɪə/', 'hears', 'heard', 'hearing', 'heard', 'We ____ cheerful birds outside the window.'),
        v('leave', '离开；留下', '/liːv/', 'leaves', 'left', 'leaving', 'left', 'Turn off lights before you ____ the classroom.'),
        v('meet', '遇见；集合', '/miːt/', 'meets', 'met', 'meeting', 'met', 'Let us ____ at the library gate at nine.'),
        v('tell', '告诉；讲述', '/tel/', 'tells', 'told', 'telling', 'told', 'Please ____ us your favorite idiom story.')
      ]
    },
    {
      unitKey: 'g56_u10', cardId: 'EN_G56_U10', grade: 'g56', unitNum: 10, unitLabel: '单元10',
      theme: '探索与未来', curriculumRef: '佛山小升初衔接 · 核心学术词',
      playStyle: 'context_echo', rarity: 'epic', cost: 3, action_type: 'attack', dmg: 40, shards: 3,
      art: 'assets/art_en_storm.jpg',
      words: [
        w('knowledge', '知识', 'n.', '/ˈnɒlɪdʒ/', '____ is the strongest magic in our arena.'),
        w('challenge', '挑战', 'n./v.', '/ˈtʃælɪndʒ/', 'Every tough ____ makes us wiser and stronger.'),
        w('discover', '发现', 'v.', '/dɪˈskʌvə/', 'Curious minds ____ amazing secrets in nature.'),
        w('protect', '保护', 'v.', '/prəˈtekt/', 'We must ____ clean rivers and green forests.'),
        w('environment', '环境', 'n.', '/ɪnˈvaɪrənmənt/', 'Planting trees improves our living ____.'),
        w('future', '未来', 'n.', '/ˈfjuːtʃə/', 'Hard work today builds a bright ____.'),
        w('energy', '能量；能源', 'n.', '/ˈenədʒi/', 'Clean solar ____ powers modern green cities.'),
        w('planet', '行星；地球', 'n.', '/ˈplænɪt/', 'Earth is our precious blue ____ in space.'),
        w('solution', '解决方案', 'n.', '/səˈluːʃn/', 'Think calmly to find the cleverest ____.'),
        w('courage', '勇气', 'n.', '/ˈkʌrɪdʒ/', 'It takes ____ to stand up and speak first.')
      ]
    },

    // =========================================================================
    // ⚡ 初中王者（7-9 年级 · 佛山外研版 FLTRP《新标准英语》+ 广东中考高频核心）· 单元1 - 单元10
    // =========================================================================
    {
      unitKey: 'g79_u01', cardId: 'EN_G79_U01', grade: 'g79', unitNum: 1, unitLabel: '单元1',
      theme: '中学启航篇', curriculumRef: '外研版七年级上 M1-M3 · 佛山初中',
      playStyle: 'shard_strike', rarity: 'rare', cost: 1, action_type: 'attack', dmg: 22, shards: 2,
      art: 'assets/art_en_bolt.jpg',
      words: [
        w('introduce', '介绍', 'v.', '/ˌɪntrəˈdjuːs/', 'Let me ____ my hometown Foshan to everyone.'),
        w('junior', '初级的；初中的', 'adj.', '/ˈdʒuːniə/', 'Welcome to ____ high school life!'),
        w('textbook', '教科书', 'n.', '/ˈtekstbʊk/', 'Highlight key phrases in your English ____.'),
        w('biology', '生物学', 'n.', '/baɪˈɒlədʒi/', 'We observe plant cells under a microscope in ____.'),
        w('geography', '地理学', 'n.', '/dʒiˈɒɡrəfi/', '____ teaches us about rivers, climates, and maps.'),
        w('chemistry', '化学', 'n.', '/ˈkemɪstri/', 'Safe lab goggles are essential in ____ class.'),
        w('physics', '物理学', 'n.', '/ˈfɪzɪks/', '____ explains how light, sound, and motion work.'),
        w('laboratory', '实验室', 'n.', '/ləˈbɒrətri/', 'Follow every safety rule inside the science ____.'),
        w('uniform', '校服；制服', 'n.', '/ˈjuːnɪfɔːm/', 'Our neat blue-and-white ____ shows school spirit.'),
        w('schedule', '时间表；日程', 'n.', '/ˈʃedjuːl/', 'Plan a balanced study ____ before exams.')
      ]
    },
    {
      unitKey: 'g79_u02', cardId: 'EN_G79_U02', grade: 'g79', unitNum: 2, unitLabel: '单元2',
      theme: '岭南佛山韵', curriculumRef: '外研版八年级上 M2 · 佛山本土文化',
      playStyle: 'context_echo', rarity: 'rare', cost: 2, action_type: 'attack', dmg: 35, shards: 2,
      art: 'assets/art_en_storm.jpg',
      words: [
        w('hometown', '家乡', 'n.', '/ˈhəʊmtaʊn/', 'Foshan is a lively ____ full of history and food.'),
        w('pottery', '陶艺；陶器', 'n.', '/ˈpɒtəri/', 'Shiwan in Foshan is famous for fine ____ art.'),
        w('kungfu', '功夫；武术', 'n.', '/ˌkʌŋˈfuː/', 'Foshan is honored as the cradle of Chinese ____.'),
        w('courtyard', '庭院；院子', 'n.', '/ˈkɔːtjɑːd/', 'Liang Garden features serene Lingnan ____ views.'),
        w('heritage', '文化遗产', 'n.', '/ˈherɪtɪdʒ/', 'Cantonese Opera is a treasure of world ____.'),
        w('local', '当地的；本土的', 'adj.', '/ˈləʊkl/', 'Visitors love tasting ____ dim sum in Foshan.'),
        w('population', '人口', 'n.', '/ˌpɒpjuˈleɪʃn/', 'The ____ of the Greater Bay Area keeps growing.'),
        w('landmark', '地标', 'n.', '/ˈlændmɑːk/', 'Ancestral Temple is an iconic cultural ____.'),
        w('craftsman', '工匠；手艺人', 'n.', '/ˈkrɑːftsmən/', 'A skilled ____ carves wood with great patience.'),
        w('lanterns', '花灯；彩灯', 'n.', '/ˈlæntənz/', 'Colorful Foshan paper ____ glow every autumn.')
      ]
    },
    {
      unitKey: 'g79_u03', cardId: 'EN_G79_U03', grade: 'g79', unitNum: 3, unitLabel: '单元3',
      theme: '科技与智联', curriculumRef: '外研版七年级上 M7 / 九上 M9 · 佛山初中',
      playStyle: 'spell_pierce', rarity: 'rare', cost: 2, action_type: 'attack', dmg: 35, shards: 2,
      art: 'assets/art_en_bolt.jpg',
      words: [
        w('technology', '科技；技术', 'n.', '/tekˈnɒlədʒi/', 'Modern ____ makes classroom learning interactive.'),
        w('keyboard', '键盘', 'n.', '/ˈkiːbɔːd/', 'Type the math answer swiftly on the ____.'),
        w('screen', '屏幕', 'n.', '/skriːn/', 'Rest your eyes after looking at a ____.'),
        w('download', '下载', 'v.', '/ˌdaʊnˈləʊd/', 'Students can ____ audio clips to practice listening.'),
        w('search', '搜索；查找', 'v./n.', '/sɜːtʃ/', 'Let us ____ reliable books for historical facts.'),
        w('connect', '连接；联系', 'v.', '/kəˈnekt/', 'Bridges ____ cities across the Pearl River.'),
        w('digital', '数字的', 'adj.', '/ˈdɪdʒɪtl/', '____ libraries store millions of books safely.'),
        w('robot', '机器人', 'n.', '/ˈrəʊbɒt/', 'Our STEM club built a line-following ____.'),
        w('software', '软件', 'n.', '/ˈsɒftweə/', 'Programmers test new ____ carefully for bugs.'),
        w('invent', '发明；创造', 'v.', '/ɪnˈvent/', 'Curiosity inspires young minds to ____ tools.')
      ]
    },
    {
      unitKey: 'g79_u04', cardId: 'EN_G79_U04', grade: 'g79', unitNum: 4, unitLabel: '单元4',
      theme: '体育与拼搏', curriculumRef: '外研版八年级上 M3 · 佛山初中',
      playStyle: 'vocab_guard', rarity: 'rare', cost: 2, action_type: 'heal_shield', dmg: 36, shards: 2,
      art: 'assets/art_en_heal.jpg',
      words: [
        w('stadium', '体育场', 'n.', '/ˈsteɪdiəm/', 'Cheers echoed across the whole ____.'),
        w('champion', '冠军', 'n.', '/ˈtʃæmpiən/', 'Through steady effort, our team became ____.'),
        w('score', '得分；比分', 'n./v.', '/skɔː/', 'She kicked a brilliant goal to raise the ____.'),
        w('marathon', '马拉松', 'n.', '/ˈmærəθən/', 'Finishing a ____ requires endurance and grit.'),
        w('medal', '奖牌', 'n.', '/ˈmedl/', 'He proudly won a gold ____ in swimming.'),
        w('training', '训练', 'n.', '/ˈtreɪnɪŋ/', 'Consistent ____ builds skill and confidence.'),
        w('fitness', '健康；体能', 'n.', '/ˈfɪtnəs/', 'Jogging every morning improves physical ____.'),
        w('spirit', '精神；斗志', 'n.', '/ˈspɪrɪt/', 'True team ____ matters more than winning alone.'),
        w('opponent', '对手', 'n.', '/əˈpəʊnənt/', 'Always shake hands and respect your ____.'),
        w('victory', '胜利', 'n.', '/ˈvɪktəri/', 'Calm thinking led us to a thrilling ____!')
      ]
    },
    {
      unitKey: 'g79_u05', cardId: 'EN_G79_U05', grade: 'g79', unitNum: 5, unitLabel: '单元5',
      theme: '生态与环保', curriculumRef: '外研版八年级上 M6 / 九上 M12 · 佛山初中',
      playStyle: 'context_echo', rarity: 'epic', cost: 2, action_type: 'attack', dmg: 36, shards: 2,
      art: 'assets/art_en_storm.jpg',
      words: [
        w('recycle', '回收利用', 'v.', '/ˌriːˈsaɪkl/', 'Sort bottles and paper so we can ____ them.'),
        w('pollution', '污染', 'n.', '/pəˈluːʃn/', 'Riding bikes helps reduce air ____ in cities.'),
        w('climate', '气候', 'n.', '/ˈklaɪmət/', 'Guangdong enjoys a warm subtropical ____.'),
        w('wildlife', '野生动植物', 'n.', '/ˈwaɪldlaɪf/', 'Wetland parks shelter rich birds and ____.'),
        w('endanger', '危及；使濒危', 'v.', '/ɪnˈdeɪndʒə/', 'Plastic waste can ____ marine animals.'),
        w('nature', '大自然', 'n.', '/ˈneɪtʃə/', 'Living in harmony with ____ brings lasting peace.'),
        w('resource', '资源', 'n.', '/rɪˈsɔːs/', 'Fresh water is a vital ____ we must save.'),
        w('plastic', '塑料的；塑料', 'n./adj.', '/ˈplæstɪk/', 'Bring cloth bags to cut down ____ waste.'),
        w('solar', '太阳能的', 'adj.', '/ˈsəʊlə/', '____ panels turn sunlight into clean electricity.'),
        w('conserve', '保护；节约', 'v.', '/kənˈsɜːv/', 'Turn off taps tightly to ____ clean water.')
      ]
    },
    {
      unitKey: 'g79_u06', cardId: 'EN_G79_U06', grade: 'g79', unitNum: 6, unitLabel: '单元6',
      theme: '文学与艺术', curriculumRef: '外研版八年级上 M5 / 九上 M7 · 佛山初中',
      playStyle: 'spell_pierce', rarity: 'rare', cost: 2, action_type: 'attack', dmg: 35, shards: 2,
      art: 'assets/art_en_bolt.jpg',
      words: [
        w('literature', '文学', 'n.', '/ˈlɪtrətʃə/', 'Classical Chinese ____ inspires readers worldwide.'),
        w('novel', '长篇小说', 'n.', '/ˈnɒvl/', 'Journey to the West is a famous classic ____.'),
        w('poem', '诗歌', 'n.', '/ˈpəʊɪm/', 'Every line in Li Bai ____ paints a vivid scene.'),
        w('character', '人物；汉字', 'n.', '/ˈkærəktə/', 'The main ____ shows wisdom and kindness.'),
        w('classic', '经典的；名著', 'adj./n.', '/ˈklæsɪk/', 'Reading a ____ book enriches your mind.'),
        w('theatre', '剧院', 'n.', '/ˈθɪətə/', 'We watched a Cantonese Opera at the grand ____.'),
        w('concert', '音乐会', 'n.', '/ˈkɒnsət/', 'Our school choir performed at the autumn ____.'),
        w('symphony', '交响乐', 'n.', '/ˈsɪmfəni/', 'Violins and flutes blended into a grand ____.'),
        w('exhibition', '展览会', 'n.', '/ˌeksɪˈbɪʃn/', 'The calligraphy ____ opened at Foshan Museum.'),
        w('translate', '翻译', 'v.', '/trænsˈleɪt/', 'Can you ____ this Tang poem into English?')
      ]
    },
    {
      unitKey: 'g79_u07', cardId: 'EN_G79_U07', grade: 'g79', unitNum: 7, unitLabel: '单元7',
      theme: '志愿与守护', curriculumRef: '外研版八年级上 M12 · 急救与公益',
      playStyle: 'vocab_guard', rarity: 'epic', cost: 2, action_type: 'shield', dmg: 38, shards: 2,
      art: 'assets/art_en_heal.jpg',
      words: [
        w('volunteer', '志愿者', 'n./v.', '/ˌvɒlənˈtɪə/', 'Many students ____ at the community library.'),
        w('medical', '医疗的', 'adj.', '/ˈmedɪkl/', 'Basic ____ first aid can save lives in danger.'),
        w('rescue', '营救；救援', 'v./n.', '/ˈreskjuː/', 'Brave firefighters rushed to ____ trapped pets.'),
        w('shelter', '庇护所；遮蔽', 'n.', '/ˈʃeltə/', 'Find safe indoor ____ during a heavy typhoon.'),
        w('bandage', '绷带', 'n.', '/ˈbændɪdʒ/', 'Wrap a clean ____ gently around the scraped knee.'),
        w('safety', '安全', 'n.', '/ˈseɪfti/', 'Campus ____ always comes first for everyone.'),
        w('emergency', '紧急情况', 'n.', '/iˈmɜːdʒənsi/', 'Stay calm and dial 120 in a medical ____.'),
        w('warning', '预警；警告', 'n.', '/ˈwɔːnɪŋ/', 'Check the typhoon ____ before heading to school.'),
        w('calm', '镇静的；冷静的', 'adj.', '/kɑːm/', 'Keep ____ and think clearly under pressure.'),
        w('community', '社区', 'n.', '/kəˈmjuːnəti/', 'Clean parks make our ____ warmer and brighter.')
      ]
    },
    {
      unitKey: 'g79_u08', cardId: 'EN_G79_U08', grade: 'g79', unitNum: 8, unitLabel: '单元8',
      theme: '中考核心动词', curriculumRef: '广东中考考纲 · 高频动词全态',
      playStyle: 'tense_storm', rarity: 'epic', cost: 3, action_type: 'attack', dmg: 43, shards: 3,
      art: 'assets/art_en_bolt.jpg',
      words: [
        v('achieve', '实现；达成', '/əˈtʃiːv/', 'achieves', 'achieved', 'achieving', 'achieved', 'Steady effort helps you ____ your goals.'),
        v('appreciate', '欣赏；感激', '/əˈpriːʃieɪt/', 'appreciates', 'appreciated', 'appreciating', 'appreciated', 'We truly ____ our teachers guidance.'),
        v('consider', '考虑；认为', '/kənˈsɪdə/', 'considers', 'considered', 'considering', 'considered', '____ every clue before choosing an option.'),
        v('encourage', '鼓励', '/ɪnˈkʌrɪdʒ/', 'encourages', 'encouraged', 'encouraging', 'encouraged', 'Good friends always ____ each other to grow.'),
        v('imagine', '想象', '/ɪˈmædʒɪn/', 'imagines', 'imagined', 'imagining', 'imagined', '____ flying over a magical cloud citadel!'),
        v('improve', '提高；改善', '/ɪmˈpruːv/', 'improves', 'improved', 'improving', 'improved', 'Reading aloud daily will ____ your fluency.'),
        v('manage', '设法做成；管理', '/ˈmænɪdʒ/', 'manages', 'managed', 'managing', 'managed', 'Learn to ____ your study time wisely.'),
        v('organize', '组织；安排', '/ˈɔːɡənaɪz/', 'organizes', 'organized', 'organizing', 'organized', 'Our class will ____ an English drama show.'),
        v('persuade', '说服；劝说', '/pəˈsweɪd/', 'persuades', 'persuaded', 'persuading', 'persuaded', 'Clear facts can ____ others politely.'),
        v('recognize', '认出；认可', '/ˈrekəɡnaɪz/', 'recognizes', 'recognized', 'recognizing', 'recognized', 'Can you ____ this classical melody instantly?')
      ]
    },
    {
      unitKey: 'g79_u09', cardId: 'EN_G79_U09', grade: 'g79', unitNum: 9, unitLabel: '单元9',
      theme: '中考高频短语', curriculumRef: '广东中考考纲 · 必考动词短语',
      playStyle: 'context_echo', rarity: 'epic', cost: 3, action_type: 'attack', dmg: 44, shards: 3,
      art: 'assets/art_en_storm.jpg',
      words: [
        w('look forward to', '期待；盼望', 'phr.', '/lʊk ˈfɔːwəd tuː/', 'We ____ visiting the science center next week.'),
        w('come up with', '想出；提出', 'phr.', '/kʌm ʌp wɪð/', 'Our team tried to ____ a creative solution.'),
        w('put off', '推迟；延期', 'phr.', '/pʊt ɒf/', 'Never ____ till tomorrow what you can do today.'),
        w('give up', '放弃', 'phr.', '/ɡɪv ʌp/', 'Keep trying and never ____ on hard problems!'),
        w('take care of', '照顾；爱护', 'phr.', '/teɪk keə ɒv/', 'Please ____ the public books in our library.'),
        w('run out of', '用完；耗尽', 'phr.', '/rʌn aʊt ɒv/', 'Plan your energy so you do not ____ cards.'),
        w('pay attention to', '注意；关注', 'phr.', '/peɪ əˈtenʃn tuː/', '____ enemy immunities before building your deck!'),
        w('depend on', '取决于；依靠', 'phr.', '/dɪˈpend ɒn/', 'Success will ____ daily curiosity and practice.'),
        w('be proud of', '以……为傲', 'phr.', '/biː praʊd ɒv/', 'We should ____ our rich Lingnan traditions.'),
        w('get along with', '与……融洽相处', 'phr.', '/ɡet əˈlɒŋ wɪð/', 'Kindness helps you ____ every classmate.')
      ]
    },
    {
      unitKey: 'g79_u10', cardId: 'EN_G79_U10', grade: 'g79', unitNum: 10, unitLabel: '单元10',
      theme: '中考巅峰冲刺', curriculumRef: '广东中考考纲 · 巅峰综合动词',
      playStyle: 'tense_storm', rarity: 'legendary', cost: 3, action_type: 'attack', dmg: 46, shards: 3,
      art: 'assets/art_en_bolt.jpg',
      words: [
        v('experience', '经历；体验', '/ɪkˈspɪəriəns/', 'experiences', 'experienced', 'experiencing', 'experienced', 'Travel lets us ____ diverse cultures firsthand.'),
        v('influence', '影响', '/ˈɪnfluəns/', 'influences', 'influenced', 'influencing', 'influenced', 'Good habits positively ____ our whole life.'),
        v('prepare', '准备', '/prɪˈpeə/', 'prepares', 'prepared', 'preparing', 'prepared', 'We ____ carefully for the final challenge.'),
        v('realize', '意识到；实现', '/ˈrɪəlaɪz/', 'realizes', 'realized', 'realizing', 'realized', 'Work hard and you will ____ your dream!'),
        v('recommend', '推荐；建议', '/ˌrekəˈmend/', 'recommends', 'recommended', 'recommending', 'recommended', 'Which storybook would you ____ to friends?'),
        v('require', '需要；要求', '/rɪˈkwaɪə/', 'requires', 'required', 'requiring', 'required', 'High-level bosses ____ smart deck strategy.'),
        v('solve', '解决；解答', '/sɒlv/', 'solves', 'solved', 'solving', 'solved', 'Team up to ____ every tricky question.'),
        v('suggest', '建议；提议', '/səˈdʒest/', 'suggests', 'suggested', 'suggesting', 'suggested', 'I ____ reviewing unit words for ten minutes daily.'),
        v('support', '支持；鼓励', '/səˈpɔːt/', 'supports', 'supported', 'supporting', 'supported', 'Teammates ____ one another through tough battles.'),
        v('succeed', '成功；达成', '/səkˈsiːd/', 'succeeds', 'succeeded', 'succeeding', 'succeeded', 'With focus and courage, you will surely ____!')
      ]
    }
  ];

  KD.BANKS.FOSHAN_EN_UNITS = FOSHAN_EN_UNITS;
})();
