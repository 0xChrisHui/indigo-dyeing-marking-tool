"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";

const provinces = [
  "北京市", "天津市", "上海市", "重庆市", "河北省", "山西省", "辽宁省", "吉林省", "黑龙江省", "江苏省", "浙江省",
  "安徽省", "福建省", "江西省", "山东省", "河南省", "湖北省", "湖南省", "广东省", "海南省", "四川省", "贵州省",
  "云南省", "陕西省", "甘肃省", "青海省", "内蒙古自治区", "广西壮族自治区", "西藏自治区", "宁夏回族自治区", "新疆维吾尔自治区",
];
const areas = {
  "hong-kong-island": { label: "港島", districts: ["中西區", "灣仔區", "東區", "南區"] },
  kowloon: { label: "九龍", districts: ["油尖旺區", "深水埗區", "九龍城區", "黃大仙區", "觀塘區"] },
  "new-territories": { label: "新界", districts: ["荃灣區", "屯門區", "元朗區", "北區", "大埔區", "西貢區", "沙田區", "葵青區", "離島區"] },
};

export const control = "min-h-11 w-full min-w-0 rounded border border-border bg-surface px-3";

export function AddressFields({ destination }: { destination: "mainland" | "hong-kong" }) {
  const t = useTranslations("checkout");
  const [area, setArea] = useState<keyof typeof areas>("hong-kong-island");
  const mainland = destination === "mainland";

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label>{t("recipient")}<input name="recipient" required maxLength={80} autoComplete="shipping name" className={control} /></label>
      <label>{t(mainland ? "phone" : "hkPhone")}
        <input name="phone" type="tel" dir="ltr" className={control} autoComplete="shipping tel" required
          maxLength={12} pattern={mainland ? "1[0-9]{10}" : "[+]852[0-9]{8}"} placeholder={mainland ? undefined : "+852"} />
      </label>
      {mainland ? <>
        <label>{t("province")}
          <select name="province" className={control} autoComplete="shipping address-level1" required defaultValue="">
            <option value="" disabled>—</option>
            {provinces.map((province) => <option key={province}>{province}</option>)}
          </select>
        </label>
        <label>{t("city")}
          <input name="city" className={control} autoComplete="shipping address-level2" list="checkout-cities" required maxLength={80} />
          <datalist id="checkout-cities"><option value="北京市" /><option value="上海市" /><option value="广州市" /></datalist>
        </label>
        <label>{t("mainlandDistrict")}
          <input name="district" className={control} autoComplete="shipping address-level3" list="checkout-districts" required maxLength={80} />
          <datalist id="checkout-districts"><option value="朝阳区" /><option value="浦东新区" /><option value="越秀区" /></datalist>
        </label>
      </> : <>
        <label>{t("area")}
          <select name="area" className={control} autoComplete="shipping address-level1" value={area}
            onChange={(event) => setArea(event.target.value as keyof typeof areas)}>
            {Object.entries(areas).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label>{t("hkDistrict")}
          <select key={area} name="district" className={control} autoComplete="shipping address-level2" required defaultValue="">
            <option value="" disabled>—</option>
            {areas[area].districts.map((district) => <option key={district}>{district}</option>)}
          </select>
        </label>
      </>}
      <label className="sm:col-span-2">{t("detail")}
        <input name="detail" className={control} autoComplete="shipping street-address" required maxLength={250} />
      </label>
    </div>
  );
}
