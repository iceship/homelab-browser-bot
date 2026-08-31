// src/config.ts

export interface NaverProductTarget {
	key: string;
	name: string;
	url: string;
}

export const NAVER_PRODUCTS: NaverProductTarget[] = [
	{
		key: "pepsi_zero_355_48",
		name: "칠성몰 펩시 제로 355ml 48캔",
		url: "https://brand.naver.com/lottechilsung/products/10566042831",
	},
	{
		key: "momos_fruity_bonbon_1kg",
		name: "모모스커피 프루티봉봉 원두 1kg",
		url: "https://brand.naver.com/momoscoffee/products/10032632384",
	},
];
