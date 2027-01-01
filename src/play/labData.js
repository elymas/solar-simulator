// Shared by the info card, the permanent play shelf and the observation book.
export const LABS = {
  rotation: { title:'우리 집의 낮과 밤', short:'낮과 밤', body:'earth', goal:'지구를 돌려 우리 집에 밤이 오게 해 봐요.' },
  phases: { title:'모양이 바뀌는 달', short:'달 모양', body:'moon', goal:'지구에서 보름달이 보일 때까지 움직여요.' },
  heat: { title:'수성과 금성', short:'온도 놀이', body:'venus', goal:'표면이 더 뜨거운 행성을 골라 봐요.' },
  ice: { title:'화산과 얼음 찾기', short:'위성 탐정', body:'io', goal:'펑펑 터지는 화산은 어디 있을까요?' },
  orbit: { title:'네레이드의 길', short:'타원 놀이', body:'nereid', goal:'네레이드를 해왕성에 가장 가까운 곳으로 옮겨 봐요.' },
  tail: { title:'혜성의 꼬리는 어디로?', short:'꼬리 놀이', body:'halley', goal:'혜성을 태양에 가까이 옮겨 봐요.' },
};

export const LAB_FOR_BODY = {
  earth:'rotation', moon:'phases', mercury:'heat', venus:'heat',
  jupiter:'ice', io:'ice', europa:'ice', halley:'tail', neptune:'orbit', nereid:'orbit',
};

export const LAB_SPEECH = {
  phases:'달이 지구를 돌면서, 햇빛을 받는 부분이 우리 눈에 다르게 보여요.',
  heat:'금성의 두꺼운 공기가 열을 붙잡아서, 수성보다 더 뜨거워요.',
};
