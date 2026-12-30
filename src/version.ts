export const APP_VERSION = '1.0.0-rc.19';
export const APP_TITLE = 'Vetorano Animator';
export function edition(version:string){
 const [base,tag]=version.split('-');
 return [`V. ${base}`,tag?.replace('.', ' ').toUpperCase(),'CENTAURO EDITION'].filter(Boolean).join(' • ');
}
export const fileStem=`Vetorano-Animator-${APP_VERSION}`;
