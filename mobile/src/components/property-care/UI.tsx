import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { Alert, Linking, Text, View, StyleSheet } from 'react-native';
import { Button } from '@/components/ui/Button';
import { SelectField } from '@/components/ui/SelectField';
import { getApiErrorMessage } from '@/lib/api-client';
import { colors, fonts } from '@/theme/tokens';
export const styles = StyleSheet.create({ card: { padding: 16, borderRadius: 16, backgroundColor: 'white', borderColor: colors.border, borderWidth: 1, gap: 12 }, text: { color: colors.ink700, fontFamily: fonts.regular, fontSize: 14 }, heading: { fontFamily: fonts.bold, fontSize: 21, color: colors.ink950 }, error: { color: '#b91c1c' }, good: { color: colors.care700 } });
export function Card({title,children}: {title?:string;children:ReactNode}) { return <View style={styles.card}>{title ? <Text accessibilityRole="header" style={styles.heading}>{title}</Text> : null}{children}</View>; }
export function Line({children}: {children:ReactNode}) { return <Text style={styles.text}>{children}</Text>; }
export function Choice({label,value,values,onChange}: {label:string;value:string;values:readonly string[];onChange:(value:string)=>void}) { return <SelectField label={label} value={value} options={values.map(value=>({value,label:value.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase())}))} onChange={onChange} />; }
export function Feedback({error,notice}: {error:string;notice:string}) { return <>{error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}{notice ? <Text accessibilityLiveRegion="polite" style={styles.good}>{notice}</Text> : null}</>; }
export function Result<T>({query,children}: {query:UseQueryResult<T>;children:(value:T)=>ReactNode}) {
  const denied = [401,403,404].includes((query.error as {response?:{status?:number}} | null)?.response?.status ?? 0);
  return <>{query.isError ? <><Text accessibilityRole="alert" style={styles.error}>{getApiErrorMessage(query.error)}</Text><Button label="Retry" variant="outline" onPress={()=>void query.refetch()} /></> : null}{query.data !== undefined && !denied ? children(query.data) : !query.isError ? <Line>Loading…</Line> : null}</>;
}
export const confirm = (title:string,message:string,action:()=>void) => Alert.alert(title,message,[{text:'Cancel',style:'cancel'},{text:'Confirm',onPress:action}]);
export function call(phone:string) { const value = phone.replace(/[^+\d]/g,''); if (/^\+?\d{10,15}$/.test(value)) void Linking.openURL(`tel:${value}`).catch(()=>Alert.alert('Unable to call','No phone app is available.')); }
