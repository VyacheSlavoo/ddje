#!/usr/bin/env python3
"""Заполняет поле use (описание) у каждой позиции в assets/js/data.js."""
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_JS = ROOT / "assets/js/data.js"


def load_products():
    cmd = (
        "const fs=require('fs');"
        f"const s=fs.readFileSync({json.dumps(str(DATA_JS))},'utf8');"
        "const fn=new Function(s+'return PRODUCTS;');"
        "console.log(JSON.stringify(fn()));"
    )
    return json.loads(subprocess.check_output(["node", "-e", cmd], text=True))


def spec_val(specs, prefix):
    for s in specs:
        if re.match(rf"^{re.escape(prefix)}[\d,.]*", s, re.I):
            return s
    return ""


def spec_int(val):
    if not val:
        return 0
    m = re.search(r"\d+", val)
    return int(m.group()) if m else 0


def grade_num(specs, mark):
    m = spec_val(specs, "М")
    if m:
        return spec_int(m)
    gm = re.search(r"\b[МM](\d{2,3})\b", mark, re.I)
    return int(gm.group(1)) if gm else 0


def price_note(p, products):
    """Для дублей с одинаковой маркой — пояснение по цене."""
    twins = sorted(
        [x for x in products if x["mark"] == p["mark"] and x["imgKey"] == p["imgKey"]],
        key=lambda x: (-(x.get("price") or 0), x["slug"]),
    )
    if len(twins) < 2:
        return ""
    prices = sorted({x["price"] for x in twins if x.get("price") is not None})
    if p.get("price") is None:
        return ""
    unit = p.get("unit") or "м³"
    idx = next(i for i, x in enumerate(twins, 1) if x["slug"] == p["slug"])
    price_fmt = f"{p['price']:,}".replace(",", " ")

    if len(prices) == 1:
        return (
            f"В прайсе на этот состав указано {price_fmt} ₽/{unit} (позиция {idx} из {len(twins)}), "
            "поэтому при заказе сразу уточните, с какой площадки удобнее отгрузка."
        )

    rank = prices.index(p["price"]) + 1 if p["price"] in prices else 0
    if rank == 1:
        tier = "самый высокий тариф на эту марку"
    elif rank == len(prices):
        tier = "самый экономичный вариант в линейке"
    else:
        tier = f"{rank}-й по цене из {len(prices)} аналогичных позиций"
    return (
        f"Стоимость в каталоге — {price_fmt} ₽/{unit}, это {tier} (строка {idx} в прайсе), "
        "а площадку отгрузки и доставку лучше согласовать с менеджером до выезда миксера."
    )


GRADE_APPLY = {
    75: "его используют как выравнивающий и подготовительный слой под плиты",
    100: "им делают отмостки, дорожки и подушки под фундамент, где нагрузка невелика",
    150: "он подходит для стяжек, заборов и лёгких фундаментов в хозпостройках",
    200: "на нём строят ленты и плиты малоэтажных домов, лестницы и благоустройство",
    250: "это типичный выбор для коттеджа: ростверки, плиты перекрытия и монолитные стены",
    300: "им заливают ответственный монолит — плиты, колонны, балки и фундаменты под кирпич",
    350: "его берут там, где выше нагрузка: паркинги, ригели и промышленные полы",
    400: "он нужен для мостовых элементов, колонн и конструкций с высоким расчётом",
    450: "его закладывают в спецобъекты с проектным запасом прочности",
    500: "им выполняют высокопрочный монолит со сжатыми сроками распалубки",
    550: "он рассчитан на объекты с особыми требованиями к жёсткости",
    600: "его применяют по индивидуальному проекту со сверхвысокой нагрузкой",
    700: "это максимальная марка линейки для исключительных инженерных задач",
}


def grade_clause(grade):
    if grade in GRADE_APPLY:
        return f"Марка М{grade} — {GRADE_APPLY[grade]}"
    if grade:
        return f"Марка М{grade} подбирается под расчётную нагрузку по проекту"
    return ""


def mobility_clause(p_val):
    n = spec_int(p_val)
    clauses = {
        1: "а подвижность П1 делает смесь жёсткой, поэтому её укладывают в узкую опалубку и густое армирование с вибронабивкой",
        2: "при подвижности П2 смесь держит форму в стенах и колоннах с частым шагом арматуры",
        3: "подвижность П3 удобна для лент, плит и ростверков при подаче миксером на частный объект",
        4: "а П4 ускоряет заполнение опалубки плит и сложных фундаментов, особенно при насосной подаче",
        5: "максимальная П5 помогает заполнить плотную арматуру без длительного виброуплотнения",
    }
    return clauses.get(n, f"подвижность {p_val} согласуют с технологом под способ укладки" if p_val else "")


def durability_clause(f_val, w_val):
    fn, wn = spec_int(f_val), spec_int(w_val)
    if fn and wn:
        if wn >= 6 and fn >= 150:
            return (
                f"Сочетание {f_val} и {w_val} рассчитано на наружные конструкции в влажном грунте "
                "и зимние циклы в Подмосковье"
            )
        if wn <= 2:
            return f"Показатели {f_val} и {w_val} ориентированы на сухую эксплуатацию внутри здания"
        return (
            f"В рецептуре заложены {f_val} и {w_val}, чтобы конструкция выдерживала типичные "
            "условия Москвы и области"
        )
    if fn:
        if fn <= 100:
            return f"{f_val} достаточен для наружных работ в умеренном климате"
        return f"Морозостойкость {f_val} даёт запас на зимние циклы и контакт с грунтом"
    if wn:
        if wn <= 4:
            return f"Водонепроницаемость {w_val} защищает фундамент от капиллярной влаги"
        return f"Показатель {w_val} нужен, когда конструкция постоянно контактирует с водой или грунтовыми водами"
    return ""


def aggregate_clause(p):
    mark = p["mark"].lower()
    section = (p.get("yandexSection") or "").lower()
    ik = p.get("imgKey", "")
    if "гранит" in mark or "гранит" in section or ik == "granite":
        return "в составе гранитный щебень, поэтому бетон плотнее и износостойче в полах и на дорогах"
    if "мелком" in section or ik == "gravel-fine":
        return "используют мелкий щебень, и смесь плотнее заполняет тонкую опалубку"
    if "гравий" in mark or "гравий" in section:
        return "рецепт на гравии даёт баланс цены и прочности для массового монолита"
    if ik == "beton-tov" or "товарн" in mark:
        return "это товарный состав с завода со стабильной рецептурой, отгрузка миксером с Коммунарки или Красногорска"
    return "смесь готовят на заводе и доставляют миксером с контролем качества"


def lcfirst(text):
    text = (text or "").strip()
    if not text:
        return ""
    return text[0].lower() + text[1:]


def sent_cap(text):
    """Первая буква заглавная без порчи «М150» и «F100»."""
    text = (text or "").strip()
    if not text:
        return ""
    return text[0].upper() + text[1:]


def build_text(*sentences, p=None, products=None):
    parts = [s.strip() for s in sentences if s and s.strip()]
    if p is not None and products is not None:
        pn = price_note(p, products)
        if pn:
            parts.append(pn)
    return " ".join(parts)


def tech_sentence(b_val, p_val, f_val, w_val):
    """Одно связное предложение про класс, подвижность и долговечность."""
    bits = []
    if b_val and b_val != "—":
        bits.append(f"класс {b_val} задаёт расчётную прочность на сжатие")
    mob = mobility_clause(p_val)
    if mob:
        if mob.startswith("а ") or mob.startswith("при ") or mob.startswith("подвижность") or mob.startswith("максимальная"):
            bits.append(mob)
        else:
            bits.append(f"а {mob}")
    dur = durability_clause(f_val, w_val)
    if not bits:
        return dur + "." if dur else ""
    head = bits[0][0].upper() + bits[0][1:]
    if len(bits) == 1:
        return head + ("; " + dur if dur else "") + "."
    if len(bits) == 2:
        second = bits[1]
        if not second.startswith(("а ", "при ", "подвижность", "максимальная")):
            second = "а " + second
        return f"{head}, {second}" + (f", {lcfirst(dur)}" if dur else "") + "."
    return f"{head}."


def opening(mark, material_clause):
    return f"«{mark}» — {material_clause}."


def describe_concrete(p, products):
    specs = p["specs"]
    grade = grade_num(specs, p["mark"])
    gc = grade_clause(grade)
    return build_text(
        opening(p["mark"], aggregate_clause(p)),
        f"{sent_cap(gc) + '.' if gc else ''}",
        tech_sentence(
            spec_val(specs, "B"),
            spec_val(specs, "П"),
            spec_val(specs, "F"),
            spec_val(specs, "W"),
        ),
        p=p,
        products=products,
    )


def describe_scheme_g(p, products):
    specs = p["specs"]
    grade = grade_num(specs, p["mark"])
    gc = grade_clause(grade)
    return build_text(
        f"«{p['mark']}» — бетон по схеме Г, поэтому рецепт привязан к проекту, а не к «усреднённому» товарному составу.",
        f"{sent_cap(gc) + ', когда в документации зафиксированы марка и показатели F/W.' if gc else 'Состав согласуют с проектом и протоколом подбора.'}",
        tech_sentence(
            spec_val(specs, "B"),
            spec_val(specs, "П"),
            spec_val(specs, "F"),
            spec_val(specs, "W"),
        ),
        p=p,
        products=products,
    )


def describe_pmd(p, products):
    mark = p["mark"]
    m = mark.lower()
    specs = p["specs"]
    grade = grade_num(specs, mark)
    dose = re.search(r"пмд[-\s]*(\d+)", m, re.I)
    d = int(dose.group(1)) if dose else 0
    temp = {5: "до −5 °C", 10: "до −10 °C", 15: "до −15 °C"}.get(d, "в мороз")
    gc = grade_clause(grade)
    return build_text(
        f"«{mark}» — зимний бетон с ПМД-{d}%, который позволяет вести заливку {temp} без потери набора прочности.",
        f"Дозировку подбирают под температуру на площадке и массу конструкции, "
        f"{(gc[0].lower() + gc[1:] + '.') if gc else 'марку согласуют с проектом.'}",
        tech_sentence(
            spec_val(specs, "B"),
            spec_val(specs, "П"),
            spec_val(specs, "F"),
            spec_val(specs, "W"),
        ),
        p=p,
        products=products,
    )


def describe_fibro(p, products):
    specs = p["specs"]
    grade = grade_num(specs, p["mark"])
    gc = grade_clause(grade)
    return build_text(
        f"«{p['mark']}» — фибробетон, где волокна перехватывают микротрещины при усадке и ударах, "
        "поэтому покрытие ведёт себя стабильнее обычного бетона.",
        f"{sent_cap(gc) + ', а смесь хорошо подходит для промышленных полов, стяжек и площадок с нагрузкой.' if gc else 'Его берут для полов, стяжек и площадок, где важна трещиностойкость.'}",
        tech_sentence(
            spec_val(specs, "B"),
            spec_val(specs, "П"),
            spec_val(specs, "F"),
            spec_val(specs, "W"),
        ),
        p=p,
        products=products,
    )


def describe_keramzit(p, products):
    mark = p["mark"]
    specs = p["specs"]
    grade = grade_num(specs, mark)
    gc = grade_clause(grade)
    mob = mobility_clause(spec_val(specs, "П"))
    extra = f", {mob}" if mob else ""
    return build_text(
        f"«{mark}» — лёгкий керамзитобетон, который снижает нагрузку на перекрытие при той же толщине слоя.",
        f"{sent_cap(gc) + ', поэтому его используют для утеплённых стяжек, кровельных уклонов и заполнения пустот.' if gc else 'Его выбирают, когда важен вес конструкции.'}{extra}",
        p=p,
        products=products,
    )


def describe_gidro(p, products):
    specs = p["specs"]
    grade = grade_num(specs, p["mark"])
    gc = grade_clause(grade)
    w = spec_val(specs, "W")
    p_val = spec_val(specs, "П")
    mob = mobility_clause(p_val)
    body = f"{gc + '. ' if gc else ''}{durability_clause('', w) or 'Плотность заливки снижает фильтрацию'}"
    if mob:
        body += f", {mob}"
    return build_text(
        f"«{p['mark']}» — гидротехнический бетон для конструкций в постоянном контакте с водой: "
        "резервуары, каналы, подпорные стены.",
        sent_cap(body) + ".",
        p=p,
        products=products,
    )


def describe_toshiy(p, products):
    grade = grade_num(p["specs"], p["mark"])
    gc = grade_clause(grade)
    return build_text(
        f"«{p['mark']}» — тощий бетон для подготовительного слоя 50–100 мм под основной монолит.",
        f"{sent_cap(gc) + ', а за счёт бедной рецептуры он выравнивает основание и экономит более дорогую марку в теле фундамента.' if gc else 'Он выравнивает основание и снижает расход основного бетона.'}",
        p=p,
        products=products,
    )


def describe_pesobeton(p, products):
    grade = grade_num(p["specs"], p["mark"])
    gc = grade_clause(grade)
    return build_text(
        f"«{p['mark']}» — пескобетон с повышенной долей песка, поэтому его берут там, где щебень не нужен.",
        f"{sent_cap(gc) + ' — для подсыпок, отмосток, бордюров и ненагруженных элементов.' if gc else 'Подходит для подсыпок, отмосток и второстепенных конструкций.'}",
        p=p,
        products=products,
    )


def describe_suhoy(p, products):
    grade = grade_num(p["specs"], p["mark"])
    gc = grade_clause(grade)
    return build_text(
        f"«{p['mark']}» — сухая смесь: воду вносят на объекте по паспорту, поэтому удобна без подъезда миксера.",
        f"{sent_cap(gc) + ' — для ремонта, малых объёмов и удалённых участков.' if gc else 'Марка и пропорции указаны в наименовании.'}",
        p=p,
        products=products,
    )


def describe_rastvor(p, products):
    mark = p["mark"]
    m = mark.lower()
    grade = grade_num(p["specs"], mark)
    gc = grade_clause(grade)

    if "цпс" in m:
        ratio = re.search(r"1:(\d+)", m)
        r = ratio.group(1) if ratio else ""
        sand = {
            "1": "максимальная доля цемента даёт прочную стяжку под финиш",
            "2": "сбалансирована для полов в жилых помещениях",
            "3": "типовая стяжка и подложка под покрытие",
            "4": "экономичная подстилка под плитку и ламинат",
            "5": "выравнивающий слой с минимальным расходом цемента",
        }.get(r, "пропорция по наименованию")
        return build_text(
            f"«{mark}» — цементно-песчаная смесь 1:{r}, где {sand}.",
            f"{sent_cap(gc) + ', наносят на подготовленное основание слоем по проекту.' if gc else 'Наносят на подготовленное основание.'}",
            p=p,
            products=products,
        )

    if "кладоч" in m:
        return build_text(
            f"«{mark}» — заводской кладочный раствор с постоянной пропорцией цемента и песка.",
            f"{sent_cap(gc) + ', поэтому им заполняют швы кирпича и блока без подбора песка на площадке.' if gc else 'Им заполняют швы кирпичной и блочной кладки.'}",
            p=p,
            products=products,
        )

    if "монтаж" in m:
        return build_text(
            f"«{mark}» — монтажный раствор для подливок под оборудование, закладные и анкеры.",
            f"{sent_cap(gc) + ', он быстро набирает прочность и даёт малую усадку.' if gc else 'Быстро набирает прочность и мало усохает.'}",
            p=p,
            products=products,
        )

    return build_text(
        f"«{mark}» — строительный раствор заводского приготовления.",
        sent_cap(gc) + "." if gc else "",
        p=p,
        products=products,
    )


def describe_armatura(p, products):
    mark = p["mark"]
    m = mark.lower()
    dia = re.search(r"(\d{1,2})\s*мм", mark, re.I)
    d = int(dia.group(1)) if dia else 0

    if "катанк" in m:
        return build_text(
            f"«{mark}» — гладкая катанка Ø{d} мм в бухтах, которую гнут для хомутов, сеток и спиралей.",
            "Удобна для вязки каркасов и мелкого армирования, когда не нужен рифленый пруток.",
            p=p,
            products=products,
        )

    if "немер" in m:
        return build_text(
            f"«{mark}» — немерная арматура смешанных диаметров для хозяйственных и временных работ.",
            "Применяют по согласованию с проектом, когда точный диаметр не критичен.",
            p=p,
            products=products,
        )

    use_by_d = {
        8: "её берут для хомутов, тонких сеток и малонагруженных элементов",
        10: "подходит для пеноблока, лёгких плит и распределительной арматуры",
        12: "типична для плит перекрытия в ИЖС, лестниц и балконов",
        14: "усиливает ленточный фундамент и средние пролёты",
        16: "основной диаметр для фундаментов и ригелей коттеджа",
        18: "нужна для балок, колонн и ответственных узлов",
        20: "закладывают в мостовые и промышленные элементы по расчёту",
        22: "для тяжёлых фундаментов и колонн с высокой нагрузкой",
        25: "для спецобъектов с проектным диаметром 25 мм",
    }
    if "а500с" in m.replace(" ", ""):
        steel = "Сталь класса А500С сваривается и даёт надёжное сцепление с бетоном в ответственном монолите."
    elif "а500" in m:
        steel = "Рифлёный пруток А500 — базовый выбор для несущих каркасов."
    elif "25г2с" in m:
        steel = "Марка 25Г2С сочетает прочность и хорошую свариваемость."
    elif "а240" in m:
        steel = "Класс А240 применяют во вспомогательных и малонагруженных элементах."
    else:
        steel = "Класс стали указан в наименовании и подбирается под проект."

    return build_text(
        f"«{mark}» — рифленая арматура Ø{d} мм, {use_by_d.get(d, 'диаметр выбирают по расчёту сечения и шага стержней')}.",
        steel,
        p=p,
        products=products,
    )


def describe_pesok(p, products):
    return build_text(
        f"«{p['mark']}» — мытый строительный песок для бетона, растворов, подушек и обратной засыпки.",
        "Модуль крупности подходит для кладочных и бетонных смесей, отгрузка кубами с площадки Бето+.",
        p=p,
        products=products,
    )


def describe_arenda(p, products):
    mark = p["mark"]
    m = mark.lower()

    if "pumi" in m or "миксер" in m:
        return build_text(
            f"«{mark}» — мобильный миксер PUMI, который подаёт смесь туда, куда не подъехать насосу.",
            "Удобен на небольших объёмах и в стеснённых условиях; смену и время подачи бронируют заранее.",
            p=p,
            products=products,
        )

    if "бетоновод" in m or "шланг" in m:
        return build_text(
            f"«{mark}» — гибкий бетоновод от миксера к опалубке на расстоянии до 30–50 м.",
            "Техника остаётся за пределами площадки, а смесь идёт по шлангу к месту заливки.",
            p=p,
            products=products,
        )

    if "труба" in m:
        length = re.search(r"(\d+)[-–](\d+)\s*м", m)
        ln = length.group(0) if length else "заданной длины"
        return build_text(
            f"«{mark}» — жёсткая бетонотруба {ln} для вертикальной подачи на этаж.",
            "Стыкуется с насосом, когда гибкого шланга не хватает по жёсткости или высоте.",
            p=p,
            products=products,
        )

    boom = re.search(r"(\d+)[-–](\d+)\s*м", m)
    if boom:
        hi = int(boom.group(2))
        if hi <= 24:
            reach = "Стрела такого вылета удобна для коттеджей и небольших плит — проще развернуться на участке."
        elif hi <= 38:
            reach = "Подходит для малоэтажных новостроек и коммерции, где нужен баланс вылета и габаритов."
        elif hi <= 52:
            reach = "Рассчитана на многоэтажку и большие объёмы заливки за смену."
        else:
            reach = "Нужна на высотных объектах, когда бетон подают на крышу или дальние оси."
        return build_text(
            f"«{mark}» — аренда автобетононасоса со стрелой {boom.group(0)}.",
            f"{reach} В смену работает оператор, поэтому время и маршрут лучше согласовать заранее.",
            p=p,
            products=products,
        )

    return build_text(f"«{mark}» — аренда техники для подачи бетона.", p=p, products=products)


def describe_product(p, products):
    mark = p["mark"].lower()
    section = (p.get("yandexSection") or "").lower()
    ik = p.get("imgKey", "")

    if p["cat"] == "pesok" or "песок" in section:
        return describe_pesok(p, products)
    if p["cat"] == "arenda":
        return describe_arenda(p, products)
    if p["cat"] == "armatura":
        return describe_armatura(p, products)
    if p["cat"] == "rastvor" or ik.startswith("rastvor"):
        return describe_rastvor(p, products)
    if ik == "scheme-g" or "схем" in section:
        return describe_scheme_g(p, products)
    if "пмд" in mark or ik == "pmd":
        return describe_pmd(p, products)
    if "фибр" in mark or ik == "fibro":
        return describe_fibro(p, products)
    if "керамзит" in mark or ik == "keramzit":
        return describe_keramzit(p, products)
    if "гидротех" in mark or ik == "gidro":
        return describe_gidro(p, products)
    if "тощ" in mark or ik == "toshiy":
        return describe_toshiy(p, products)
    if "пескобетон" in mark or ik == "pesobeton":
        return describe_pesobeton(p, products)
    if "сухой" in mark or ik == "suhoy":
        return describe_suhoy(p, products)
    return describe_concrete(p, products)


def patch_data_js(products):
    text = DATA_JS.read_text(encoding="utf-8")
    for p in products:
        desc = describe_product(p, products)
        esc = json.dumps(desc, ensure_ascii=False)
        slug = json.dumps(p["slug"], ensure_ascii=True)
        pattern2 = rf"(slug:{re.escape(slug)},.*?use:)(?:\"\"|\"(?:\\.|[^\"])*\")"
        text, n2 = re.subn(pattern2, rf"\1{esc}", text, count=1)
        if not n2:
            raise SystemExit(f"Could not patch slug {p['slug']}")
    DATA_JS.write_text(text, encoding="utf-8")


def main():
    products = load_products()
    descriptions = {p["slug"]: describe_product(p, products) for p in products}
    uniq = len(set(descriptions.values()))
    dup_groups = {}
    for p in products:
        key = (p["mark"], p["imgKey"])
        dup_groups.setdefault(key, []).append(p["slug"])
    multi = sum(1 for v in dup_groups.values() if len(v) > 1)
    print(f"Generated {len(descriptions)} descriptions ({uniq} unique texts)")
    print(f"Mark+group duplicates: {multi} groups")
    patch_data_js(products)
    print(f"Patched → {DATA_JS}")


if __name__ == "__main__":
    main()
