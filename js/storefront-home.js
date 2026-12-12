export const homeBlockKinds = {
    'home-art': '首页宣传图',
    'home-video': '首页视频',
    'home-shelf': '首页推荐商品',
    'case-art': '案例页图片',
    'case-banner': '案例页轮播',
};

const blockTitle = {
    1: '产品分类展示', 2: '产品分类入口', 3: '工厂视频与推荐',
    4: '宣传横幅', 5: '公司介绍入口', 6: '视频与公司简介',
    7: '第一个推荐区的横幅', 9: '第二个推荐区的横幅', 11: '第三个推荐区的横幅',
    13: '第四个推荐区的横幅', 16: '询价宣传图', 18: '第一个滚动图墙',
    19: '第二个滚动图墙', 20: '底部悬浮询价横幅',
};

export function homeBlockLabel(section, index, groupName) {
    if (section.editorTitle) return section.editorTitle;
    if (section.kind === 'shelf') return groupName ? groupName + ' · 推荐商品' : '推荐商品';
    return blockTitle[index] || '宣传横幅';
}

export function homeBlockEntry(config, id, page = 'home') {
    const section = config[page][id];
    if (!section) return null;
    const fields = { ...section };
    if (section.kind === 'video') {
        fields.video = section.video || config.video;
        fields.introTitle = section.introduction?.title;
        fields.introParagraphs = section.introduction?.paragraphs;
    }
    for (const [index, region] of (section.regions || []).entries()) {
        fields['regionTarget.' + index] = region.target;
        if (region.image) fields['regionImage.' + index] = region.image;
    }
    return fields;
}

export function orderedHome(home) {
    return home.map((section, id) => ({ section, id }))
        .sort((a, b) => (a.section.displayOrder ?? a.id) - (b.section.displayOrder ?? b.id));
}
