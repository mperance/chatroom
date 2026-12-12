/* 《脑力守护者：知识卡牌对决》过牌卡专属新题型全量题库（144 题）
 * - 语文 3 大新题型（72 题）：错别字火眼金睛 / 修辞手法辨析 / 文史常识·病句·文言实词
 * - 英语 3 大新题型（72 题）：情景交际问答 / 核心语法填空 / 近反义词与固定搭配
 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});

  // 1. 语文低段新题型：错别字与形近字辨析（24 题）
  const CN_TYPO_BANK = [
    { q: '【火眼识字】选出正确填入括号的字：画龙点（ ）', ans: '睛', w: ['晴', '精', '情'], exp: '“画龙点睛”指点上眼睛，目字旁“睛”。' },
    { q: '【火眼识字】选出正确填入括号的字：青（ ）绿水', ans: '山', w: ['衫', '删', '杉'], exp: '“青山绿水”形容风景优美。' },
    { q: '【火眼识字】选出【没有错别字】的一项：', ans: '欣欣向荣', w: ['心心向荣', '欣欣向容', '新新向荣'], exp: '“欣欣向荣”形容草木茂盛、生机勃勃。' },
    { q: '【火眼识字】选出正确填入括号的字：川（ ）不息', ans: '流', w: ['留', '刘', '硫'], exp: '“川流不息”形容行人车马像水流一样连续不断。' },
    { q: '【火眼识字】选出正确填入括号的字：再（ ）再厉', ans: '接', w: ['节', '结', '截'], exp: '“再接再厉”意为一次又一次继续努力。' },
    { q: '【火眼识字】选出【没有错别字】的一项：', ans: '迫不及待', w: ['迫不急待', '破不及待', '迫不及代'], exp: '“迫不及待”的“及”是来得及的意思。' },
    { q: '【火眼识字】选出正确填入括号的字：刻（ ）铭心', ans: '骨', w: ['古', '谷', '鼓'], exp: '“刻骨铭心”形容记忆深刻，永远不忘。' },
    { q: '【火眼识字】选出【没有错别字】的一项：', ans: '全神贯注', w: ['全神灌注', '全神惯注', '全心贯注'], exp: '“全神贯注”意为全部精神集中在一点上。' },
    { q: '【火眼识字】选出正确填入括号的字：一（ ）不染', ans: '尘', w: ['沉', '晨', '陈'], exp: '“一尘不染”形容非常干净纯洁。' },
    { q: '【火眼识字】选出正确填入括号的字：百折不（ ）', ans: '挠', w: ['饶', '绕', '浇'], exp: '“百折不挠”的“挠”是提手旁，意为弯曲屈服。' },
    { q: '【火眼识字】选出【没有错别字】的一项：', ans: '兴高采烈', w: ['兴高彩烈', '性高采烈', '兴高采列'], exp: '“采”指神采，不是彩色“彩”。' },
    { q: '【火眼识字】选出正确填入括号的字：精益求（ ）', ans: '精', w: ['睛', '晴', '清'], exp: '“精益求精”指已经很好了还要求更好。' },
    { q: '【火眼识字】选出正确填入括号的字：专心（ ）志', ans: '致', w: ['至', '制', '治'], exp: '“专心致志”意为把心思全放在上面。' },
    { q: '【火眼识字】选出【没有错别字】的一项：', ans: '一丝不苟', w: ['一丝不狗', '一思不苟', '一丝不钩'], exp: '“苟”指马虎、随便，“一丝不苟”形容认真细致。' },
    { q: '【火眼识字】选出正确填入括号的字：名（ ）其实', ans: '副', w: ['付', '幅', '富'], exp: '“名副其实”的“副”表示相称、符合。' },
    { q: '【火眼识字】选出正确填入括号的字：走（ ）无路', ans: '投', w: ['头', '偷', '透'], exp: '“走投无路”意为无路可走、陷入绝境。' },
    { q: '【火眼识字】选出【没有错别字】的一项：', ans: '川流不息', w: ['穿流不息', '川流不惜', '串流不息'], exp: '“川”指河流，“川流不息”不要写成“穿流”。' },
    { q: '【火眼识字】选出正确填入括号的字：不可思（ ）', ans: '议', w: ['义', '意', '艺'], exp: '“不可思议”指无法想象，难以理解。' },
    { q: '【火眼识字】选出正确填入括号的字：自（ ）自足', ans: '给', w: ['己', '及', '级'], exp: '“自给自足”读作 zì jǐ zì zú，写作“给”。' },
    { q: '【火眼识字】选出【没有错别字】的一项：', ans: '实事求是', w: ['实是求是', '实事求事', '时事求是'], exp: '“实事求是”指从实际出发探求真理。' },
    { q: '【火眼识字】选出正确填入括号的字：川（ ）峻岭', ans: '山', w: ['衫', '闪', '善'], exp: '“崇山峻岭”/“山峻岭”均用“山”字。' },
    { q: '【火眼识字】选出正确填入括号的字：千（ ）万壑', ans: '山', w: ['仙', '杉', '扇'], exp: '“千山万壑”形容山峦连绵，山谷纵横。' },
    { q: '【火眼识字】选出正确填入括号的字：手不（ ）卷', ans: '释', w: ['失', '试', '室'], exp: '“手不释卷”意为手里总是拿着书，形容勤奋好学。' },
    { q: '【火眼识字】选出【没有错别字】的一项：', ans: '鸦雀无声', w: ['雅雀无声', '鸦鹊无声', '亚雀无声'], exp: '“鸦雀无声”指连乌鸦麻雀的声音都没有，非常安静。' }
  ];

  // 2. 语文中段新题型：修辞手法辨析（24 题）
  const CN_RHETORIC_BANK = [
    { q: '【修辞辨析】“飞流直下三千尺，疑是银河落九天”主要运用了什么修辞？', ans: '夸张与比喻', w: ['拟人与排比', '设问与反问', '借代与反复'], exp: '“三千尺”是极度夸张，“银河”是生动比喻。' },
    { q: '【修辞辨析】“春风轻轻抚摸着小草的脸庞，唤醒了沉睡的大地。”运用了什么修辞？', ans: '拟人', w: ['夸张', '排比', '反问'], exp: '赋予春风“抚摸”、大地“沉睡”的人类动作，是拟人。' },
    { q: '【修辞辨析】“弯弯的月亮像一只金色的小船挂在夜空。”运用了什么修辞？', ans: '比喻', w: ['拟人', '排比', '设问'], exp: '把“月亮”比作“小船”，有喻词“像”，是明喻。' },
    { q: '【修辞辨析】“燕子去了，有再来的时候；杨柳枯了，有再青的时候；桃花谢了，有再开的时候。”运用了？', ans: '排比', w: ['夸张', '反问', '比喻'], exp: '三个结构相同、语气一致的句式连用，构成排比。' },
    { q: '【修辞辨析】“不知细叶谁裁出，二月春风似剪刀。”运用了哪两种修辞？', ans: '设问与比喻', w: ['反问与夸张', '排比与对偶', '反复与借代'], exp: '自问自答为设问，把春风比作剪刀为比喻。' },
    { q: '【修辞辨析】“难道我们不应该珍惜宝贵的学习时光吗？”运用了什么修辞？', ans: '反问', w: ['设问', '拟人', '比喻'], exp: '用疑问句式表达肯定的语气（应该珍惜），只问不答是反问。' },
    { q: '【修辞辨析】“两个黄鹂鸣翠柳，一行白鹭上青天。”在句式结构上突出运用了？', ans: '对偶', w: ['夸张', '设问', '反问'], exp: '字数相等、词性相对、意境工整，是经典对偶句。' },
    { q: '【修辞辨析】“教室里安静极了，连一根针掉在地上都听得见！”运用了什么修辞？', ans: '夸张', w: ['比喻', '排比', '设问'], exp: '用“听见针掉地”极度突出安静程度，属于缩小夸张。' },
    { q: '【修辞辨析】“是谁创造了人类世界？是我们劳动群众。”运用了什么修辞？', ans: '设问', w: ['反问', '拟人', '夸张'], exp: '先提出问题再自己回答，属于设问，引人深思。' },
    { q: '【修辞辨析】“宁静的夜晚，只有那天上的星星正在窃窃私语。”运用了什么修辞？', ans: '拟人', w: ['比喻', '夸张', '对偶'], exp: '星星“窃窃私语”把星星人格化，是拟人手法。' },
    { q: '【修辞辨析】“危楼高百尺，手可摘星辰。”突出运用了什么修辞？', ans: '夸张', w: ['排比', '设问', '拟人'], exp: '“手可摘星辰”极度夸张楼阁之高耸。' },
    { q: '【修辞辨析】“书是人类进步的阶梯。”运用了什么修辞？', ans: '比喻', w: ['拟人', '夸张', '反问'], exp: '用“是”连接本体“书”和喻体“阶梯”，是暗喻（比喻）。' },
    { q: '【修辞辨析】“海内存知己，天涯若比邻。”主要运用了什么修辞？', ans: '对偶与比喻', w: ['排比与设问', '拟人与反复', '反问与夸张'], exp: '上下句工整对仗（对偶），且将天涯比若近邻。' },
    { q: '【修辞辨析】“桃树、杏树、梨树，你不让我，我不让你，都开满了花赶趟儿。”运用了？', ans: '拟人', w: ['反问', '夸张', '对偶'], exp: '花树“不让”“赶趟儿”，赋予人的情态，是拟人。' },
    { q: '【修辞辨析】“心灵是一方广袤的天空，它包容着世间的一切。”运用了什么修辞？', ans: '比喻', w: ['排比', '设问', '反问'], exp: '把“心灵”比作“广袤的天空”，属于暗喻。' },
    { q: '【修辞辨析】“山朗润起来了，水涨起来了，太阳的脸红起来了。”包含哪两种修辞？', ans: '排比与拟人', w: ['设问与反问', '夸张与借代', '比喻与对偶'], exp: '三句并列构成排比，“太阳的脸红起来”为拟人。' },
    { q: '【修辞辨析】“这难道不是大自然赠予我们的神奇画卷吗？”运用了什么修辞？', ans: '反问与比喻', w: ['设问与拟人', '排比与对偶', '夸张与反复'], exp: '“难道不是……吗”是反问，“神奇画卷”是比喻。' },
    { q: '【修辞辨析】“白发三千丈，缘愁似个长。”最核心的修辞手法是？', ans: '夸张', w: ['拟人', '排比', '设问'], exp: '白发长到“三千丈”，以极度夸张写愁思之深重。' },
    { q: '【修辞辨析】“盼望着，盼望着，东风来了，春天的脚步近了。”开头“盼望着，盼望着”用了？', ans: '反复', w: ['夸张', '对偶', '反问'], exp: '连续重复同一词语以强化急切期待的情感，叫反复。' },
    { q: '【修辞辨析】“大漠沙如雪，燕山月似钩。”两句共同运用了什么修辞？', ans: '比喻与对偶', w: ['拟人与设问', '夸张与反问', '排比与反复'], exp: '沙比作雪、月比作钩（比喻），且两句工整对仗（对偶）。' },
    { q: '【修辞辨析】“海底是否没有一点儿声音呢？不是的，海底的动物常常在窃窃私语。”运用了？', ans: '设问与拟人', w: ['反问与夸张', '比喻与排比', '对偶与借代'], exp: '自问自答为设问，“窃窃私语”为拟人。' },
    { q: '【修辞辨析】“桂林的山真奇啊，桂林的山真秀啊，桂林的山真险啊！”运用了什么修辞？', ans: '排比', w: ['比喻', '设问', '反问'], exp: '三个结构相同的感叹句并列，增强气势，是排比。' },
    { q: '【修辞辨析】“感时花溅泪，恨别鸟惊心。”赋予花鸟人的悲伤情感，属于？', ans: '拟人与对偶', w: ['夸张与设问', '反问与排比', '比喻与反复'], exp: '花落泪、鸟惊心是典型拟人，且上下句严密对偶。' },
    { q: '【修辞辨析】“问君能有几多愁？恰似一江春水向东流。”运用了？', ans: '设问与比喻', w: ['反问与拟人', '排比与对偶', '夸张与反复'], exp: '先设问愁有多少，再将愁比喻成滚滚东流的春水。' }
  ];

  // 3. 语文初中新题型：文学常识、语病门诊与文言实词（24 题）
  const CN_LIT_BUG_BANK = [
    { q: '【文言实词】《论语》“温故而知新”中，“故”的含义是？', ans: '学过的旧知识', w: ['缘故原因', '故意刻意', '老朋友'], exp: '“温故而知新”指温习旧知识从而得到新理解。' },
    { q: '【文学常识】被后世分别尊称为“诗仙”与“诗圣”的唐代诗人是？', ans: '李白与杜甫', w: ['白居易与王维', '李白与苏轼', '杜甫与王昌龄'], exp: '李白豪放飘逸称“诗仙”，杜甫沉郁顿挫称“诗圣”。' },
    { q: '【语病门诊】下列句子中【没有语病】的一项是？', ans: '通过这次实践活动，我开阔了眼界。', w: ['通过这次实践活动，使我开阔了眼界。', '能否坚持阅读，是提高写作水平的关键。', '他大约花了差不多两小时写完作业。'], exp: 'A 句主语完整；B 缺主语；C 两面对一面；D “大约”与“差不多”重复。' },
    { q: '【文言实词】“学而不思则罔，思而不学则殆”中，“罔”的意思是？', ans: '迷惑、感到迷茫', w: ['没有、无', '死亡、危险', '编织渔网'], exp: '只读书不思考就会迷惑而无所得（罔）。' },
    { q: '【文学常识】中国古典四大名著中，以三国时期历史演义为题材的是？', ans: '《三国演义》', w: ['《水浒传》', '《西游记》', '《红楼梦》'], exp: '罗贯中著《三国演义》，描写东汉末至西晋初群雄逐鹿。' },
    { q: '【语病门诊】“为了防止这类安全事故不再发生，学校加强了巡查。”该句的语病是？', ans: '否定不当（逻辑相反）', w: ['缺少主语', '搭配不当', '语序混乱'], exp: '“防止”与“不再发生”双重否定导致意思变成“让它发生”，应删去“不”。' },
    { q: '【文言实词】《桃花源记》“豁然开朗”中，“豁然”形容？', ans: '开阔敞亮的样子', w: ['突然害怕的样子', '急流奔涌的样子', '昏暗模糊的样子'], exp: '形容从狭窄山洞走出来后视野一下子开阔明亮。' },
    { q: '【文学常识】“唐宋八大家”之首、倡导古文运动的唐代文学家是？', ans: '韩愈', w: ['柳宗元', '苏轼', '欧阳修'], exp: '韩愈名列唐宋八大家之首，苏轼赞其“文起八代之衰”。' },
    { q: '【语病门诊】下列句子中【没有语病】的一项是？', ans: '春天的校园洋溢着勃勃生机。', w: ['他的语文成绩不仅在全班，而且在全校也很突出。', '我们要养成认真听讲、及时复习的好习惯和态度。', '全校师生热烈讨论并听取了校长的报告。'], exp: 'B 关联词位置或递进尚可但 C 搭配不当（养成态度）、D 语序不当（先听取再讨论），A 最规范无歧义。' },
    { q: '【文言实词】“醉翁之意不在酒”中，“意”的准确含义是？', ans: '情趣、意趣', w: ['意见看法', '料想猜测', '回忆思念'], exp: '出自欧阳修《醉翁亭记》，“意”指情趣、心意。' },
    { q: '【文学常识】《史记》是中国第一部纪传体通史，其作者是西汉史学家？', ans: '司马迁', w: ['司马光', '班固', '陈寿'], exp: '司马迁著《史记》（鲁迅赞为“史家之绝唱”）；司马光主编《资治通鉴》。' },
    { q: '【语病门诊】“听到这个好消息，他激动得热泪盈眶，忍不住流下了泪水。”语病在于？', ans: '语义重复啰嗦', w: ['成分残缺', '搭配不当', '主客颠倒'], exp: '“热泪盈眶”与“流下了泪水”语义重复。' },
    { q: '【文言实词】《陋室铭》“谈笑有鸿儒，往来无白丁”中，“鸿儒”指？', ans: '博学的人', w: ['高飞的大雁', '红色的衣服', '富贵的商人'], exp: '“鸿”意为大，“鸿儒”指学识渊博的学者。' },
    { q: '【文学常识】“一门父子三词客，千古文章四大家”中的“父子三词客”指北宋？', ans: '苏洵、苏轼、苏辙', w: ['曹操、曹丕、曹植', '王羲之、王献之', '杜甫、杜牧、杜荀鹤'], exp: '“三苏”苏洵、苏轼、苏辙同列唐宋八大家。' },
    { q: '【文言实词】《岳阳楼记》“先天下之忧而忧”中，第一个“先”的词性与含义是？', ans: '在……之前', w: ['祖先先人', '首先第一', '去世的人'], exp: '在天下人担忧之前先担忧，体现士大夫担当。' },
    { q: '【文学常识】我国第一部诗歌总集，收录西周至春秋时期 305 篇诗歌的是？', ans: '《诗经》', w: ['《楚辞》', '《乐府诗集》', '《全唐诗》'], exp: '《诗经》分风、雅、颂三部分，是我国最早的诗歌总集。' },
    { q: '【语病门诊】“他身穿一件蓝色运动服和一顶鸭舌帽走进操场。”该句语病是？', ans: '搭配不当（身穿帽子）', w: ['缺少主语', '否定不当', '句式杂糅'], exp: '“身穿”不能搭配“鸭舌帽”，应改为“身穿……戴着一顶鸭舌帽”。' },
    { q: '【文言实词】《木兰诗》“旦辞爷娘去，暮宿黄河边”中，“旦”的意思是？', ans: '早晨', w: ['夜晚', '元旦', '一旦'], exp: '“旦”对“暮”，指早晨离开父母出发。' },
    { q: '【文学常识】《朝花夕拾》和《呐喊》都是中国现代哪位文学巨匠的代表作？', ans: '鲁迅', w: ['老舍', '巴金', '朱自清'], exp: '《朝花夕拾》为散文集，《呐喊》为短篇小说集，均由鲁迅创作。' },
    { q: '【文言实词】《出师表》“三顾臣于草庐之中”中，“顾”的意思是？', ans: '拜访、探望', w: ['回头看', '照顾抚养', '顾虑担心'], exp: '刘备“三顾茅庐”，此处“顾”指诚恳拜访。' },
    { q: '【语病门诊】“校园里盛开着红的、黄的、白的等五颜六色的玫瑰和鲜花。”语病在于？', ans: '概念并列不当（包含关系）', w: ['缺少谓语', '语序颠倒', '否定不当'], exp: '“鲜花”已包含“玫瑰”，两者不能并列连用。' },
    { q: '【文学常识】宋代豪放派词人代表除苏轼外，还有写出“醉里挑灯看剑”的？', ans: '辛弃疾', w: ['柳永', '李清照', '晏殊'], exp: '苏轼与辛弃疾并称“苏辛”，为宋词豪放派双璧。' },
    { q: '【文言实词】《爱莲说》“出淤泥而不染”中，“染”的意思是？', ans: '沾染（污秽）', w: ['给布染色', '感染生病', '迅速奔跑'], exp: '莲花从淤泥长出却不沾染污秽，象征高洁品格。' },
    { q: '【文学常识】成语“韦编三绝”讲述的是哪位古代思想家勤读《周易》的故事？', ans: '孔子', w: ['孟子', '老子', '墨子'], exp: '孔子晚年反复研读《周易》，穿竹简的牛皮绳断了多次。' }
  ];

  // 4. 英语低段新题型：日常情景交际问答（24 题）
  const EN_DIALOGUE_BANK = [
    { q: '【情景交际】朋友送给你一份生日礼物，你最礼貌的回答是？', ans: 'Thank you so much!', w: ['You are welcome.', 'See you tomorrow.', 'Good night!'], exp: '收到礼物应道谢 “Thank you so much!”。' },
    { q: '【情景交际】对方说 “Thank you very much!”，你的恰当回应是？', ans: "You're welcome.", w: ['Nice to meet you.', 'I am fine.', 'Excuse me.'], exp: '回应别人的感谢用 “You\'re welcome.（不客气）”。' },
    { q: '【情景交际】同学问你 “How old are you?”，正确的回答是？', ans: "I'm ten years old.", w: ["I'm fine, thank you.", "It's ten o'clock.", "I'm from China."], exp: '“How old are you?” 询问年龄，回答岁数。' },
    { q: '【情景交际】初次见到新同学，对方说 “Nice to meet you.”，你应回答？', ans: 'Nice to meet you, too.', w: ['Goodbye!', 'Yes, please.', 'No problem.'], exp: '回应初次见面问候用 “Nice to meet you, too.”。' },
    { q: '【情景交际】不小心踩到同学的脚，你应该立刻说？', ans: "I'm sorry!", w: ['Thank you!', 'Good luck!', 'Well done!'], exp: '表达歉意用 “I\'m sorry!”。' },
    { q: '【情景交际】对方道歉说 “I\'m sorry.”，表示没关系应该说？', ans: "That's OK.", w: ['Here you are.', 'Yes, I do.', 'Good morning.'], exp: '回应道歉表示没关系用 “That\'s OK.” 或 “Never mind.”。' },
    { q: '【情景交际】想知道现在几点钟，应该怎么用英语问？', ans: 'What time is it?', w: ['What day is it?', 'What colour is it?', 'How much is it?'], exp: '询问时间用 “What time is it?”。' },
    { q: '【情景交际】买文具时想问铅笔盒多少钱，应该说？', ans: 'How much is it?', w: ['How many is it?', 'How old is it?', 'Where is it?'], exp: '询问价格用 “How much is it?”。' },
    { q: '【情景交际】把书递给同桌时，应该说哪句话？', ans: 'Here you are.', w: ['Here I am.', 'Look at me.', 'Come in, please.'], exp: '递给对方东西时常用 “Here you are.（给你）”。' },
    { q: '【情景交际】早上进教室见到老师，礼貌的问候是？', ans: 'Good morning, teacher!', w: ['Good night, teacher!', 'See you later!', 'Happy birthday!'], exp: '早晨问好用 “Good morning!”。' },
    { q: '【情景交际】对方问 “How are you?”，最标准的回答是？', ans: "I'm fine, thank you.", w: ["I'm a student.", "I like apples.", "It's sunny today."], exp: '询问近况/身体如何，回答 “I\'m fine, thank you.”。' },
    { q: '【情景交际】想借用同桌的橡皮，礼貌的请求是？', ans: 'May I borrow your eraser?', w: ['Give me your eraser!', 'Is this my eraser?', 'Where is your bag?'], exp: '“May I borrow...?” 是礼貌借用物品的句型。' },
    { q: '【情景交际】朋友今天过生日，你应该祝福他？', ans: 'Happy birthday to you!', w: ['Happy New Year!', 'Good afternoon!', 'Have a nice dream!'], exp: '祝生日快乐用 “Happy birthday to you!”。' },
    { q: '【情景交际】放学和同学们道别时应该说？', ans: 'See you tomorrow!', w: ['Nice to meet you!', 'Good morning!', 'Excuse me.'], exp: '放学告别常用 “See you tomorrow!（明天见）”。' },
    { q: '【情景交际】想知道今天天气怎么样，应该问？', ans: "What's the weather like today?", w: ['What day is it today?', 'What is your name?', 'How do you go to school?'], exp: '询问天气用 “What\'s the weather like today?”。' },
    { q: '【情景交际】在商店里，店员热情询问需要什么帮助通常会说？', ans: 'Can I help you?', w: ['Can you help me?', 'What do you do?', 'Who are you?'], exp: '购物场景中店员常用 “Can I help you?（请问要买点什么？）”。' },
    { q: '【情景交际】对方问 “Do you like apples?”，表示喜欢应回答？', ans: 'Yes, I do.', w: ['Yes, I am.', 'Yes, it is.', 'Yes, I can.'], exp: 'Do 开头的一般疑问句，肯定回答用 “Yes, I do.”。' },
    { q: '【情景交际】对方问 “Can you swim?”，表示会游泳应回答？', ans: 'Yes, I can.', w: ['Yes, I do.', 'Yes, I am.', 'No, I do.'], exp: 'Can 开头的一般疑问句，回答仍用情态动词 can。' },
    { q: '【情景交际】想向陌生人问路前，礼貌的开场白是？', ans: 'Excuse me.', w: ['Sorry to hear that.', 'You are welcome.', 'Good job!'], exp: '打扰别人问路或借过先说 “Excuse me.（打扰一下）”。' },
    { q: '【情景交际】同学考了满分，你称赞他“干得好”应该说？', ans: 'Well done!', w: ['Never mind.', 'Hurry up!', 'Be careful!'], exp: '“Well done!” / “Good job!” 用于夸奖表现出色。' },
    { q: '【情景交际】对方问 “Where are you from?”，正确回答是？', ans: "I'm from China.", w: ["I'm nine years old.", "I go by bus.", "It's on the desk."], exp: '询问来自哪里用 “I\'m from + 地点”。' },
    { q: '【情景交际】妈妈问 “Would you like some milk?”，想喝时礼貌回答？', ans: 'Yes, please.', w: ['Yes, I like.', 'No, I am not.', 'Here you are.'], exp: '“Would you like...?” 接受邀请用 “Yes, please.”。' },
    { q: '【情景交际】睡觉前跟爸爸妈妈道晚安应该说？', ans: 'Good night!', w: ['Good evening!', 'Good afternoon!', 'See you soon!'], exp: '睡前道晚安用 “Good night!”。' },
    { q: '【情景交际】对方提议 “Let\'s play football!”，表示赞同应说？', ans: 'Great! Let\'s go!', w: ['Thank you!', 'Yes, it is.', 'I\'m sorry.'], exp: '赞同对方提议用 “Great! / Good idea!”。' }
  ];

  // 5. 英语高段新题型：核心语法填空（24 题）
  const EN_GRAMMAR_BANK = [
    { q: '【语法填空】My birthday is ___ May 1st.', ans: 'on', w: ['in', 'at', 'to'], exp: '具体某一天（May 1st）前用介词 on。' },
    { q: '【语法填空】There ___ two books and a pen on the desk.', ans: 'are', w: ['is', 'am', 'be'], exp: 'there be 句型遵循就近原则，two books 为复数故用 are。' },
    { q: '【语法填空】Listen! She ___ singing an English song.', ans: 'is', w: ['am', 'are', 'do'], exp: 'Listen! 提示现在进行时，主语 she 配 is。' },
    { q: '【语法填空】I have ___ umbrella in my schoolbag.', ans: 'an', w: ['a', 'the', '/'], exp: 'umbrella 以元音音素 /ʌ/ 开头，不定冠词用 an。' },
    { q: '【语法填空】He usually ___ to school by bike.', ans: 'goes', w: ['go', 'going', 'went'], exp: 'usually 表一般现在时，第三人称单数 he 配 goes。' },
    { q: '【语法填空】We get up ___ 7:00 every morning.', ans: 'at', w: ['in', 'on', 'for'], exp: '具体钟点（7:00）前用介词 at。' },
    { q: '【语法填空】Tom is ___ than his younger brother.', ans: 'taller', w: ['tall', 'tallest', 'more tall'], exp: '标志词 than 提示比较级，tall 的比较级是 taller。' },
    { q: '【语法填空】___ you go to the park yesterday?', ans: 'Did', w: ['Do', 'Does', 'Are'], exp: 'yesterday 为一般过去时，实义动词疑问句助动词用 Did。' },
    { q: '【语法填空】Look at ___! They are playing basketball.', ans: 'them', w: ['they', 'their', 'theirs'], exp: '介词 at 后接人称代词宾格 them。' },
    { q: '【语法填空】How many ___ are there in your class?', ans: 'students', w: ['student', 'a student', 'studying'], exp: 'How many 后必须接可数名词复数 students。' },
    { q: '【语法填空】We often go swimming ___ summer.', ans: 'in', w: ['on', 'at', 'of'], exp: '季节（summer）与月份前用介词 in。' },
    { q: '【语法填空】My mother ___ a teacher. She loves her students.', ans: 'is', w: ['am', 'are', 'be'], exp: '主语 My mother 为单数第三人称，be 动词用 is。' },
    { q: '【语法填空】I would like ___ some orange juice.', ans: 'to drink', w: ['drink', 'drinking', 'drank'], exp: 'would like to do sth. 固定搭配接动词不定式。' },
    { q: '【语法填空】She can ___ the piano very well.', ans: 'play', w: ['plays', 'playing', 'played'], exp: '情态动词 can 后必须接动词原形 play。' },
    { q: '【语法填空】Is this ruler ___? — Yes, it is mine.', ans: 'yours', w: ['you', 'your', 'yourself'], exp: '空后无名词，需用名词性物主代词 yours (= your ruler)。' },
    { q: '【语法填空】They ___ going to visit the museum tomorrow.', ans: 'are', w: ['is', 'am', 'will'], exp: 'be going to 表将来，主语 They 配 are。' },
    { q: '【语法填空】The library is ___ the classroom and the playground.', ans: 'between', w: ['in', 'on', 'under'], exp: 'between A and B 表示“在 A 和 B 之间”。' },
    { q: '【语法填空】She doesn\'t ___ any brothers or sisters.', ans: 'have', w: ['has', 'had', 'having'], exp: '助动词 doesn\'t 后接动词原形 have。' },
    { q: '【语法填空】Which season do you like ___, spring, summer or autumn?', ans: 'best', w: ['good', 'well', 'better'], exp: '三者及以上比较用最高级 best。' },
    { q: '【语法填空】Don\'t ___ in the library! Please keep quiet.', ans: 'shout', w: ['shouts', 'shouting', 'shouted'], exp: '否定祈使句 Don\'t 后接动词原形 shout。' },
    { q: '【语法填空】There is ___ milk in the glass.', ans: 'some', w: ['a', 'an', 'many'], exp: 'milk 为不可数名词，肯定句中用 some 修饰。' },
    { q: '【语法填空】My father enjoys ___ newspapers after dinner.', ans: 'reading', w: ['read', 'to read', 'reads'], exp: 'enjoy doing sth. 固定搭配接动名词 reading。' },
    { q: '【语法填空】This storybook is very ___. All kids love it.', ans: 'interesting', w: ['interested', 'interest', 'interests'], exp: '修饰事物“故事书有趣”用 -ing 形容词 interesting。' },
    { q: '【语法填空】We must ___ our hands before meals.', ans: 'wash', w: ['washes', 'washing', 'washed'], exp: '情态动词 must 后接动词原形 wash。' }
  ];

  // 6. 英语初中新题型：近反义词辨析与高频短语搭配（24 题）
  const EN_SYNONYM_BANK = [
    { q: '【近义替换】与单词 “enormous” 意思最接近的是？', ans: 'huge', w: ['tiny', 'narrow', 'weak'], exp: 'enormous 与 huge 均表示“巨大的”。' },
    { q: '【反义辨析】与单词 “ancient” 意思相反的是？', ans: 'modern', w: ['old', 'historic', 'early'], exp: 'ancient（古代的）反义词为 modern（现代的）。' },
    { q: '【高频短语】I am looking forward to ___ from you soon.', ans: 'hearing', w: ['hear', 'heard', 'hears'], exp: 'look forward to 中 to 是介词，后接动名词 hearing。' },
    { q: '【近义替换】与短语 “give up” 意思相近的动词是？', ans: 'quit', w: ['continue', 'begin', 'keep'], exp: 'give up 与 quit 均表示“放弃、停止”。' },
    { q: '【反义辨析】与单词 “polite” 意思相反的是？', ans: 'rude', w: ['kind', 'gentle', 'friendly'], exp: 'polite（有礼貌的）反义词为 rude / impolite（粗鲁的）。' },
    { q: '【高频短语】Please ___ the lights when you leave the room.', ans: 'turn off', w: ['turn on', 'turn up', 'get on'], exp: 'turn off 意为“关闭（电器/灯光）”。' },
    { q: '【近义替换】与单词 “rapid” 意思最接近的是？', ans: 'fast', w: ['slow', 'quiet', 'heavy'], exp: 'rapid 与 fast 均意为“迅速的、快速的”。' },
    { q: '【反义辨析】与单词 “brave” 意思相反的是？', ans: 'cowardly', w: ['strong', 'clever', 'honest'], exp: 'brave（勇敢的）反义词为 cowardly（胆小的）。' },
    { q: '【高频短语】You can ___ new words in a dictionary.', ans: 'look up', w: ['look after', 'look out', 'look for'], exp: 'look up 表示“（在词典/资料中）查阅”。' },
    { q: '【近义替换】与单词 “clever” 意思最接近的是？', ans: 'intelligent', w: ['lazy', 'careless', 'shy'], exp: 'clever 与 intelligent 均表示“聪明的、有智慧的”。' },
    { q: '【反义辨析】与单词 “success” 意思相反的名词是？', ans: 'failure', w: ['victory', 'progress', 'reward'], exp: 'success（成功）反义词为 failure（失败）。' },
    { q: '【高频短语】She is good ___ solving math puzzles.', ans: 'at', w: ['in', 'on', 'with'], exp: 'be good at doing sth. 表示“擅长做某事”。' },
    { q: '【近义替换】与单词 “purchase” 意思最接近的是？', ans: 'buy', w: ['sell', 'borrow', 'lend'], exp: 'purchase 是 buy（购买）的正式近义词。' },
    { q: '【反义辨析】与单词 “generous（慷慨的）” 意思相反的是？', ans: 'selfish', w: ['helpful', 'warm', 'active'], exp: 'generous（慷慨大方的）反义词为 selfish / stingy（自私的/吝啬的）。' },
    { q: '【高频短语】Never ___ till tomorrow what you can do today.', ans: 'put off', w: ['put on', 'put up', 'put out'], exp: 'put off 意为“推迟、拖延”。' },
    { q: '【近义替换】与单词 “wealthy” 意思最接近的是？', ans: 'rich', w: ['poor', 'healthy', 'hungry'], exp: 'wealthy 与 rich 均表示“富有的”。' },
    { q: '【反义辨析】与单词 “increase（增加）” 意思相反的是？', ans: 'decrease', w: ['improve', 'grow', 'double'], exp: 'increase（增长）反义词为 decrease（减少）。' },
    { q: '【高频短语】It took me two hours ___ the science project.', ans: 'to finish', w: ['finish', 'finishing', 'finished'], exp: 'It takes sb. time to do sth. 固定句型用不定式。' },
    { q: '【近义替换】与单词 “discover” 意思最接近的是？', ans: 'find out', w: ['hide', 'forget', 'lose'], exp: 'discover 与 find out 均表示“发现、查明”。' },
    { q: '【反义辨析】与单词 “permanent（永久的）” 意思相反的是？', ans: 'temporary', w: ['forever', 'constant', 'steady'], exp: 'permanent（永久的）反义词为 temporary（暂时的）。' },
    { q: '【高频短语】My parents are always proud ___ my progress.', ans: 'of', w: ['in', 'at', 'for'], exp: 'be proud of... 固定搭配表示“为……感到自豪”。' },
    { q: '【近义替换】与单词 “assist” 意思最接近的是？', ans: 'help', w: ['stop', 'refuse', 'ignore'], exp: 'assist 与 help 均表示“协助、帮助”。' },
    { q: '【反义辨析】与单词 “accept（接受）” 意思相反的是？', ans: 'refuse', w: ['receive', 'agree', 'allow'], exp: 'accept（接受）反义词为 refuse / reject（拒绝）。' },
    { q: '【高频短语】Could you please ___ my little cat while I am away?', ans: 'take care of', w: ['take off', 'take out', 'take up'], exp: 'take care of = look after，意为“照顾、照料”。' }
  ];

  KD.DRAW_BANKS = {
    cn_typo: CN_TYPO_BANK,
    cn_rhetoric: CN_RHETORIC_BANK,
    cn_lit_bug: CN_LIT_BUG_BANK,
    en_dialogue: EN_DIALOGUE_BANK,
    en_grammar: EN_GRAMMAR_BANK,
    en_synonym: EN_SYNONYM_BANK
  };
})();
