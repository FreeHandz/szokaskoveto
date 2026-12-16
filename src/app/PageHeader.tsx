import { Link } from 'react-router-dom';
import { Icon } from '../ui/Icon';

export function PageHeader({ title, back }: { title: string; back?: string }) {
  return (
    <div className="page-header">
      {back && (
        <Link to={back} className="icon-btn" aria-label="Vissza">
          <Icon name="left" />
        </Link>
      )}
      <h1>{title}</h1>
    </div>
  );
}
