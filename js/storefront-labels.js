const labels = {
    en: ['Home', 'Products', 'Company profile', 'Project Cases', 'Contact', 'Contact supplier', 'No matching products.', 'Product unavailable', 'Browse all products', 'All products', 'Product categories', 'Recommendations', 'Top Picks', 'Company Overview'],
    zh: ['首页', '产品', '公司介绍', '项目案例', '联系我们', '联系供应商', '没有匹配的产品。', '产品暂不可用', '浏览所有产品', '全部产品', '商品分类', '推荐商品', '精选产品', '公司概况'],
    es: ['Inicio', 'Productos', 'Perfil de la empresa', 'Proyectos', 'Contacto', 'Contactar al proveedor', 'No hay productos que coincidan.', 'Producto no disponible', 'Ver todos los productos', 'Todos los productos', 'Categorías de productos', 'Recomendaciones', 'Destacados', 'Información de la empresa'],
    fr: ['Accueil', 'Produits', 'Présentation de l’entreprise', 'Projets', 'Contact', 'Contacter le fournisseur', 'Aucun produit correspondant.', 'Produit indisponible', 'Voir tous les produits', 'Tous les produits', 'Catégories de produits', 'Recommandations', 'Sélection', 'Présentation de l’entreprise'],
    de: ['Startseite', 'Produkte', 'Unternehmensprofil', 'Projekte', 'Kontakt', 'Anbieter kontaktieren', 'Keine passenden Produkte.', 'Produkt nicht verfügbar', 'Alle Produkte ansehen', 'Alle Produkte', 'Produktkategorien', 'Empfehlungen', 'Auswahl', 'Unternehmensübersicht'],
    pt: ['Início', 'Produtos', 'Perfil da empresa', 'Projetos', 'Contato', 'Contatar fornecedor', 'Nenhum produto encontrado.', 'Produto indisponível', 'Ver todos os produtos', 'Todos os produtos', 'Categorias de produtos', 'Recomendações', 'Destaques', 'Sobre a empresa'],
    ru: ['Главная', 'Товары', 'О компании', 'Проекты', 'Контакты', 'Связаться с поставщиком', 'Подходящих товаров нет.', 'Товар недоступен', 'Посмотреть все товары', 'Все товары', 'Категории товаров', 'Рекомендации', 'Избранное', 'Обзор компании'],
    ar: ['الرئيسية', 'المنتجات', 'نبذة عن الشركة', 'المشاريع', 'اتصل بنا', 'اتصل بالمورد', 'لا توجد منتجات مطابقة.', 'المنتج غير متاح', 'تصفح جميع المنتجات', 'جميع المنتجات', 'فئات المنتجات', 'التوصيات', 'مختارات', 'نظرة عامة على الشركة'],
};
const keys = ['home', 'products', 'company', 'cases', 'contact', 'contactSupplier', 'noMatches', 'unavailable', 'browse', 'allProducts', 'categories', 'recommendations', 'top', 'overview'];
export function storefrontLabel(language, key) {
    const index = keys.indexOf(key);
    return (labels[language] || labels.en)[index];
}
